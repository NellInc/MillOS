// @vitest-environment node
import {
  COMMUNITY_ROSTER,
  communityPassengerWalkHours,
  sampleCommunityPerson,
} from '../../simulation/communityLife';
import { shelterStepMetres } from '../../constants/stepFreePaths';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { buildProcessPads } from '../infrastructure/OptimizedFactoryInfrastructure';
import { ROUND_GRIPS } from '../village/rounds/roundsGrips';
import { createWorkerFootwear } from './workerFootwear';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  WORKER_EYE_CENTRES,
  WORKER_HAIR_GEOMETRIES,
  createWorkerShirtTrim,
  createWorkerLabCoatGeometry,
} from './SharedWorkerGeometries';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import {
  createSeatedWorkerPose,
  SKIRT_OVER_LAP,
  createWorkerHandPose,
  createWorkerGesture,
  easeWorkerGesture,
  sampleWorkerGesture,
  passengerGesture,
  sampleConsoleGesture,
  sampleRecognition,
  createWorkerEyeBlink,
  createWorkerFaceExpression,
  sampleWorkerBlink,
  createWorkerGaze,
  sampleWorkerGaze,
  workerHeldToolGrip,
} from './workerPose';
import { COMMUNITY_ANCHORS } from '../../constants/communityLayout';
import { getWorkerAppearance, type WorkerMotionState } from './workerTypes';
import { workerContacts } from './workerContacts';
import { taperBrows } from './workerPortrait';
import { WHEELCHAIR } from '../../constants/accessibilityLayout';
import {
  CANAL_FOOTBRIDGE_ACCESS,
  MILL_GATE_SOLIDS,
  canalBridgeWalkingHeight,
} from '../../constants/publicRealmLayout';
import { createWorkerHandheldMount, WORKER_TOOL_GEOMETRIES } from './WorkerTools';
import { createWorkerBodyLod } from './workerBodyLod';
import { createWorkerHeadClosure, WORKER_HAIR_FIT } from './workerHeadClosure';
import {
  createWorkerFaceColours,
  softenWorkerFaceNormals,
  dressWorkerHands,
  retainWorkerBrows,
  shareWorkerSkin,
  createBakerApron,
  createWorkerLabCoat,
  createWorkerAccessoryPair,
  setWorkerPupilPose,
  setWorkerPupilBlink,
} from '../models/WorkerModel';

/**
 * `expect(actual).toEqual(expected)` for whole vertex/index buffers, with the
 * same verdict. The matcher walks a typed array element by element through
 * its generic equality, which was a third of this file's CPU time; a plain
 * loop proves the common case (same type, same length, every element
 * `Object.is`-equal) in microseconds, and anything else still goes to
 * `toEqual` for its own decision and diff.
 */
function expectSameArray(
  actual: ArrayLike<number> | undefined,
  expected: ArrayLike<number> | undefined
): void {
  if (
    actual &&
    expected &&
    actual.constructor === expected.constructor &&
    actual.length === expected.length
  ) {
    let same = true;
    for (let i = 0; i < actual.length && same; i++) same = Object.is(actual[i], expected[i]);
    if (same) return;
  }
  expect(actual).toEqual(expected);
}

/**
 * The actual-rig tests skin, pose and ray-test the real bodies through many
 * clip frames; that work is the assertion, not overhead. Measured alone with
 * `--maxWorkers=1` (2026-10-20, after `expectSameArray`): the slowest, baker
 * linen masculine/0.95, took 15.4 s at ~5-8 runnable per core and the arm and
 * workwear finishes 4-5 s; before `expectSameArray` the same tests took up to
 * 33.7 s at ~10 per core. The 10 s default fails them under the ~16 per core
 * this machine reaches. Later the same day baker linen masculine/0.95 took
 * 41.2 s at ~50 runnable per core beside a render, 1.5x short of 60 s, so the
 * file allows 120 s per test.
 */
vi.setConfig({ testTimeout: 120_000 });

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
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
    bodies.set(body, gltf);
  }
});

describe('authored worker assets and actual seated deformation', () => {
  for (const body of ['masculine', 'feminine']) {
    it(`${body} places contacts at the planted boots and actual chair wheels on supported ground`, () => {
      const { scene, animations } = bodies.get(body)!;
      const root = new THREE.Group(),
        holder = new THREE.Group();
      holder.name = 'authored-worker';
      holder.add(clone(scene));
      root.add(holder);
      root.rotation.y = 1.2;
      const batch = workerContacts(1);
      const p = batch.geometry.getAttribute('position'),
        colours = batch.geometry.getAttribute('color');
      const motion: WorkerMotionState = {
        seated: false,
        activity: 'walking',
        enabled: true,
        groundSpeed: 1.6,
        phase: 0,
      };
      const eye = new THREE.Vector3(0, 1, 4);
      const draw = () => batch.update([root], [{ motion }], eye, 64, 1);
      const centre = (i: number) => {
        const a = new THREE.Vector3();
        for (let j = i; j < i + 6; j++) a.add(new THREE.Vector3().fromBufferAttribute(p, j));
        return a.multiplyScalar(1 / 6);
      };
      expect(draw()).toBe(30);
      const foot = root.getObjectByName('FootL')!,
        start = foot.position.clone();
      const heel = foot.localToWorld(new THREE.Vector3(0, 0.004, 0.023));
      const baseline = centre(6);
      expect(baseline.x).toBeCloseTo(heel.x, 5);
      expect(baseline.z).toBeCloseTo(heel.z, 5);
      const raised = foot.getWorldPosition(new THREE.Vector3());
      raised.y += 0.31;
      foot.position.copy(foot.parent!.worldToLocal(raised));
      expect(draw()).toBe(18);
      foot.position.copy(start);
      const mixer = new THREE.AnimationMixer(holder.children[0]);
      const walk = THREE.AnimationClip.findByName(animations, 'worker-walk')!;
      mixer.clipAction(walk).play();
      let min = 30,
        max = 0,
        travel = 0;
      for (let i = 0; i < 48; i++) {
        mixer.setTime((walk.duration * i) / 48);
        const count = draw();
        min = Math.min(min, count);
        max = Math.max(max, count);
        travel = Math.max(travel, baseline.distanceTo(centre(6)));
      }
      expect(travel).toBeGreaterThan(0.15);
      expect(min).toBeLessThan(max);
      expect(max).toBe(30);
      root.position.set(-145, CANAL_FOOTBRIDGE_ACCESS.deckY, CANAL_FOOTBRIDGE_ACCESS.z);
      eye.copy(root.position);
      expect(draw()).toBeGreaterThan(0);
      expect(p.getY(0)).toBeCloseTo(CANAL_FOOTBRIDGE_ACCESS.deckY + 0.01, 5);
      root.position.y += 0.2;
      expect(draw()).toBe(0);
      root.position.set(0, 0, 0);
      eye.set(0, 1, 4);
      motion.seated = true;
      expect(draw()).toBe(0);
      motion.mobility = 'wheelchair';
      motion.cycling = true;
      expect(draw()).toBe(30);
      for (const [index, x, z] of [
        [6, -WHEELCHAIR.wheelX, WHEELCHAIR.axleZ],
        [12, -WHEELCHAIR.casterX, WHEELCHAIR.casterAxleZ],
        [18, WHEELCHAIR.wheelX, WHEELCHAIR.axleZ],
        [24, WHEELCHAIR.casterX, WHEELCHAIR.casterAxleZ],
      ]) {
        const contact = root.localToWorld(new THREE.Vector3(x, 0, z));
        expect(centre(index).x).toBeCloseTo(contact.x, 5);
        expect(centre(index).z).toBeCloseTo(contact.z, 5);
        expect(colours.getW(index)).toBeGreaterThan(colours.getW(0));
      }
      root.userData.aboard = true;
      expect(draw()).toBe(0);
      root.userData.aboard = false;
      eye.set(0, 1, 50);
      expect(draw()).toBe(0);
      eye.set(0, 1, 4);
      root.visible = false;
      expect(draw()).toBe(0);
      expect(batch.geometry.drawRange.count).toBe(0);
      batch.geometry.dispose();
    });

    it(`${body} has all semantic clips and grounded skin`, () => {
      const gltf = bodies.get(body)!;
      expect(gltf.animations.map((clip) => clip.name)).toEqual(
        expect.arrayContaining([
          'worker-idle',
          'worker-walk',
          'worker-run',
          'worker-break',
          'worker-inspect',
          'worker-repair',
          'worker-supervise',
          'worker-radio',
          'worker-sample',
        ])
      );
      const scene = clone(gltf.scene);
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(scene, true);
      expect(Math.abs(box.min.y)).toBeLessThan(0.01);
      expect(box.max.y).toBeGreaterThan(1.6);
      let triangles = 0;
      let meshes = 0;
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        meshes++;
        triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
      });
      expect(meshes).toBe(body === 'masculine' ? 13 : 12);
      expect(triangles).toBe(body === 'masculine' ? 5240 : 6112);
    });
    for (const height of [0.95, 1.08]) {
      it(`${body} seats at .46 m for height ${height}, restores exact standing pose`, () => {
        const gltf = bodies.get(body)!;
        const scene = clone(gltf.scene);
        const wrapper = new THREE.Group();
        wrapper.scale.set(1, height, 1);
        wrapper.add(scene);
        const mixer = new THREE.AnimationMixer(scene);
        mixer.clipAction(gltf.animations.find((clip) => clip.name === 'worker-break')!).play();
        mixer.update(0);
        wrapper.updateMatrixWorld(true);
        const bodyBone = scene.getObjectByName('Body')!;
        const before = bodyBone.position.clone();
        const pose = createSeatedWorkerPose(scene, height);
        pose.apply();
        const pos = (name: string) =>
          scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
        expect(pos('Hips').y).toBeCloseTo(0.55, 4);
        expect(pos('Hips').z).toBeCloseTo(0, 4);
        for (const side of ['L', 'R']) {
          expect(pos(`LowerLeg${side}`).z - pos(`UpperLeg${side}`).z).toBeGreaterThan(0.3);
          expect(pos(`LowerLeg${side}`).y).toBeCloseTo(0.46, 3);
          expect(pos(`Foot${side}`).y).toBeCloseTo(0.03, 4);
          expect(pos(`Wrist${side}`).z).toBeGreaterThan(pos(`LowerArm${side}`).z);
        }
        scene.traverse((object) => {
          if ((object as THREE.SkinnedMesh).isSkinnedMesh)
            (object as THREE.SkinnedMesh).skeleton.update();
        });
        const box = new THREE.Box3().setFromObject(scene, true);
        expect(box.min.y).toBeGreaterThanOrEqual(0);
        expect(box.min.y).toBeLessThan(0.012);
        expect(box.max.y).toBeLessThan(1.6);
        pose.restore();
        for (let frame = 0; frame < 20; frame++) {
          pose.apply();
          expect(pos('Hips').y).toBeCloseTo(0.55, 4);
          pose.restore();
        }
        expect(bodyBone.position.toArray()).toEqual(before.toArray());
      });
    }
  }
});

it('anonymous profiles are deterministic, varied and role appropriate', () => {
  expect(getWorkerAppearance('Engineer', '#345678', 'crew-engineer')).toEqual(
    getWorkerAppearance('Engineer', '#345678', 'crew-engineer')
  );
  expect(getWorkerAppearance('Quality', '', 'q').tool).toBe('sample-kit');
  expect(getWorkerAppearance('Gardener', '', 'g').tool).toBe('trowel');
  expect(getWorkerAppearance('Baker', '', 'b').tool).toBe('bread-tray');
  // Work loops follow the role, not the outfit: the courier wears operator kit
  // but checks her cart; operators keep the authored inspect work.
  expect(getWorkerAppearance('Logistics', '', 'village-courier').workAction).toBe('cartcheck');
  expect(getWorkerAppearance('Operator', '', 'mill-operator-west').workAction).toBe('operate');
  expect(getWorkerAppearance('Shopkeeper', '', 's').workAction).toBe('stocktake');
  for (const role of ['Baker', 'Gardener', 'Shopkeeper', 'Resident', 'Passenger', 'Cyclist']) {
    const appearance = getWorkerAppearance(role, '#345678', role);
    expect(appearance.hasHardHat).toBe(false);
    expect(appearance.hasVest).toBe(false);
    expect(appearance.heightScale).toBeGreaterThanOrEqual(0.95);
    expect(appearance.heightScale).toBeLessThanOrEqual(1.08);
  }
});

describe('cycling feet, saddle and handlebar anchors on actual authored rigs', () => {
  for (const body of ['masculine', 'feminine'])
    for (const height of [0.95, 1.08]) {
      it(`${body} reaches the saddle, pedals and bars at height ${height}`, () => {
        const gltf = bodies.get(body)!;
        const scene = clone(gltf.scene);
        const wrapper = new THREE.Group();
        const width = height === 0.95 ? 0.96 : 1.06;
        wrapper.scale.set(width, height, width);
        wrapper.add(scene);
        const mixer = new THREE.AnimationMixer(scene);
        mixer.clipAction(gltf.animations.find((clip) => clip.name === 'worker-break')!).play();
        mixer.update(0);
        wrapper.updateMatrixWorld(true);
        const originalBody = scene.getObjectByName('Body')!.position.clone();
        const pose = createSeatedWorkerPose(scene, height, width);
        const pos = (name: string) =>
          scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
        let maxArmScale = 0,
          maxLegScale = 0,
          minY = Infinity,
          maxY = -Infinity,
          minSoleGap = Infinity,
          maxSoleGap = -Infinity;
        for (let frame = 0; frame < 16; frame++) {
          const phase = (frame / 16) * Math.PI * 2;
          pose.applyCycling(phase);
          expect(pos('Hips').y).toBeCloseTo(0.95, 4);
          expect(pos('Hips').z).toBeCloseTo(-0.1, 4);
          for (const side of ['L', 'R']) {
            const sign = side === 'L' ? 1 : -1;
            const foot = pos(`Foot${side}`);
            expect(foot.x).toBeCloseTo(sign * 0.16, 4);
            expect(foot.y).toBeCloseTo(0.412 + sign * 0.15 * Math.cos(phase), 4);
            expect(foot.z).toBeCloseTo(0.04 + sign * 0.15 * Math.sin(phase), 4);
            // A palm on each grip of the round's bicycle, just over its middle (C12).
            const palm = pos(`Middle1${side}`).lerp(pos(`Middle2${side}`), 0.5);
            const [x, y, z] = ROUND_GRIPS.at;
            const grip = new THREE.Vector3(sign * x, y + 0.024, z - 0.006);
            expect(palm.distanceTo(grip), `${side} palm ${palm.toArray()}`).toBeLessThan(0.012);
            expect(pos(`LowerLeg${side}`).z).toBeGreaterThan(-0.05);
            maxArmScale = Math.max(maxArmScale, scene.getObjectByName(`LowerArm${side}`)!.scale.y);
            maxLegScale = Math.max(maxLegScale, scene.getObjectByName(`LowerLeg${side}`)!.scale.y);
            expect(scene.getObjectByName(`LowerArm${side}`)!.scale.y).toBeLessThan(1.01);
            expect(scene.getObjectByName(`LowerLeg${side}`)!.scale.y).toBeLessThan(1.01);
          }
          scene.traverse((object) => {
            if ((object as THREE.SkinnedMesh).isSkinnedMesh)
              (object as THREE.SkinnedMesh).skeleton.update();
          });
          const soles = [Infinity, Infinity];
          const vertex = new THREE.Vector3();
          scene.traverse((object) => {
            const mesh = object as THREE.SkinnedMesh;
            if (!mesh.isSkinnedMesh || !mesh.parent?.name.includes('Worker_Feet')) return;
            for (let index = 0; index < mesh.geometry.attributes.position.count; index++) {
              mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld);
              const side = vertex.x > 0 ? 0 : 1;
              soles[side] = Math.min(soles[side], vertex.y);
            }
          });
          for (let side = 0; side < 2; side++) {
            const sign = side === 0 ? 1 : -1;
            const treadTop = 0.36 + sign * 0.15 * Math.cos(phase) + 0.0245;
            const gap = soles[side] - treadTop;
            minSoleGap = Math.min(minSoleGap, gap);
            maxSoleGap = Math.max(maxSoleGap, gap);
            expect(gap, `sole contact ${body}/${height}/${phase}/${side}`).toBeGreaterThanOrEqual(
              0
            );
            expect(gap, `sole floats ${body}/${height}/${phase}/${side}`).toBeLessThan(0.007);
          }
          const box = new THREE.Box3().setFromObject(scene, true);
          minY = Math.min(minY, box.min.y);
          maxY = Math.max(maxY, box.max.y);
          expect(box.min.y).toBeGreaterThan(0.1);
          expect(box.max.y).toBeLessThan(1.95);
          pose.restore();
          expect(scene.getObjectByName('Body')!.position.toArray()).toEqual(originalBody.toArray());
        }
        if (process.env.MILLOS_POSE_MEASURE === '1')
          process.stdout.write(
            JSON.stringify({
              body,
              height,
              width,
              maxArmScale,
              maxLegScale,
              minY,
              maxY,
              minSoleGap,
              maxSoleGap,
            }) + '\n'
          );
      });
    }
});

describe('task hand contacts and platform seating', () => {
  for (const body of ['masculine', 'feminine'])
    for (const height of [0.95, 1.08]) {
      for (const task of ['push', 'pull', 'bake', 'garden'] as const)
        it(`${body}/${height} ${task} has real hand contacts`, () => {
          const gltf = bodies.get(body)!;
          const scene = clone(gltf.scene);
          const wrapper = new THREE.Group();
          const width = height === 0.95 ? 0.96 : 1.06;
          wrapper.scale.set(width, height, width);
          wrapper.add(scene);
          const mixer = new THREE.AnimationMixer(scene);
          mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-break')!).play();
          mixer.update(0);
          wrapper.updateMatrixWorld(true);
          const pose = createSeatedWorkerPose(scene, height, width);
          const standingPelvis = scene
            .getObjectByName('Hips')!
            .getWorldPosition(new THREE.Vector3()).y;
          pose.applyTask(task);
          if (task !== 'garden')
            expect(
              scene.getObjectByName('Hips')!.getWorldPosition(new THREE.Vector3()).y
            ).toBeCloseTo(standingPelvis, 4);
          const pos = (name: string) =>
            scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
          for (const side of ['L', 'R']) {
            const sign = side === 'L' ? 1 : -1;
            const palm = pos(`Middle1${side}`).lerp(pos(`Middle2${side}`), 0.5);
            const expected =
              task === 'bake' || (task === 'garden' && side === 'L')
                ? workerHeldToolGrip(task, side as 'L' | 'R', undefined, new THREE.Vector3())
                : task === 'garden'
                  ? new THREE.Vector3(-0.12, 0.4, 0.26)
                  : new THREE.Vector3(sign * 0.32, 1.05, task === 'push' ? 0.2 : -0.2);
            expect(palm.distanceTo(expected), `${side} palm ${palm.toArray()}`).toBeLessThan(0.012);
            expect(
              scene.getObjectByName(`LowerArm${side}`)!.scale.y,
              `${side} arm stretch`
            ).toBeLessThan(1.05);
            expect(
              scene.getObjectByName(`LowerLeg${side}`)!.scale.y,
              `${side} leg stretch`
            ).toBeLessThan(1.05);
          }
          scene.traverse((o) => {
            if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.update();
          });
          const box = new THREE.Box3().setFromObject(scene, true);
          expect(box.min.y).toBeGreaterThan(-0.015);
          if (task === 'garden') {
            expect(box.max.y).toBeLessThan(1.15);
            // Vegetable heads top out at .64m; keep the gardener's face above them.
            expect(pos('Head').y).toBeGreaterThan(0.72);
            // The raised bed's near timber face is world z=10.395, top y=.25.
            // Working if low trouser/boot vertices stay on the path side of it.
            const vertex = new THREE.Vector3();
            let furthestLowVertex = -Infinity;
            scene.traverse((object) => {
              const mesh = object as THREE.SkinnedMesh;
              if (!mesh.isSkinnedMesh || !/Worker_(?:Feet|Legs)/.test(mesh.parent?.name ?? ''))
                return;
              for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
                mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
                if (vertex.y < 0.255) furthestLowVertex = Math.max(furthestLowVertex, vertex.z);
              }
            });
            expect(
              furthestLowVertex + COMMUNITY_ANCHORS.allotmentGardener.position[2]
            ).toBeLessThan(10.395);
          }
          pose.restore();
        });
      it(`${body}/${height} bus soles clear the .11m floor without moving the seat`, () => {
        const gltf = bodies.get(body)!;
        const scene = clone(gltf.scene);
        const wrapper = new THREE.Group();
        wrapper.scale.set(1, height, 1);
        wrapper.position.y = 0.062;
        wrapper.add(scene);
        const mixer = new THREE.AnimationMixer(scene);
        mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-break')!).play();
        mixer.update(0);
        wrapper.updateMatrixWorld(true);
        const pose = createSeatedWorkerPose(scene, height);
        pose.apply(0.048);
        scene.traverse((o) => {
          if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.update();
        });
        const box = new THREE.Box3().setFromObject(scene, true);
        expect(scene.getObjectByName('Hips')!.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(
          0.612,
          4
        );
        expect(box.min.y).toBeGreaterThan(0.11);
        expect(box.min.y).toBeLessThan(0.124);
      });
    }
});

it('cart grips preserve both authored walking foot trajectories', () => {
  for (const body of ['masculine', 'feminine'])
    for (const task of ['push', 'pull'] as const) {
      const gltf = bodies.get(body)!;
      const scene = clone(gltf.scene);
      const mixer = new THREE.AnimationMixer(scene);
      const clip = gltf.animations.find((c) => c.name === 'worker-walk')!;
      mixer.clipAction(clip).play();
      const pose = createSeatedWorkerPose(scene);
      for (let frame = 0; frame < 8; frame++) {
        mixer.setTime((clip.duration * frame) / 8);
        scene.updateMatrixWorld(true);
        const before = ['L', 'R'].map((side) =>
          scene.getObjectByName(`Foot${side}`)!.getWorldPosition(new THREE.Vector3())
        );
        pose.applyTask(task);
        for (let side = 0; side < 2; side++) {
          const suffix = side === 0 ? 'L' : 'R';
          expect(
            scene
              .getObjectByName(`Foot${suffix}`)!
              .getWorldPosition(new THREE.Vector3())
              .distanceTo(before[side])
          ).toBeLessThan(0.0001);
          expect(scene.getObjectByName(`LowerArm${suffix}`)!.scale.y).toBeLessThan(1.05);
          expect(scene.getObjectByName(`LowerLeg${suffix}`)!.scale.y).toBeLessThan(1.05);
        }
        pose.restore();
      }
    }
});

it('finds the album before lifting it and looks across the spread without shifting the grip', () => {
  const at = (time: number, door = 0) => {
    const g = createWorkerGesture();
    passengerGesture(g, { side: -1, bend: 0, brake: 0, door }, time);
    return g;
  };
  expect(at(7.08).lookPitch).toBeGreaterThan(0.2);
  expect(at(7.08).toolY).toBe(at(6).toolY);
  expect(at(8).lookYaw).toBeLessThan(-0.1);
  expect(at(8.7).lookYaw).toBeGreaterThan(0.1);
  expect(at(8).toolY).toBe(at(8.7).toolY);
  expect(at(8.7, 1).lookYaw).toBeLessThan(0);
});

it('locates the customer and the sample before the hands move, then checks the result', () => {
  const g = createWorkerGesture();
  sampleWorkerGesture('serve', 1.42, g);
  expect(g.lookYaw).toBeGreaterThan(0.1);
  expect(g.toolYaw).toBe(0);
  sampleWorkerGesture('sample', 0.29, g);
  expect(g.lookYaw).toBeGreaterThan(0.15);
  expect(g.workStroke).toBe(0);
  sampleWorkerGesture('sample', 6.7, g);
  expect(g.workCheck).toBe(0);
  expect(g.lookPitch).toBeGreaterThan(0.3);
});

it('answers a neighbour once with a dip and recovery, leaving the hands free', () => {
  const g = createWorkerGesture();
  sampleWorkerGesture('idle', 0, g);
  const baseline = { ...g };
  expect(sampleRecognition(0.36, 0.9, -0.1, g)).toBeGreaterThan(0.7);
  expect(g.lookYaw).toBe(0.58);
  expect(g.lookPitch).toBeGreaterThan(0);
  expect(g.greetingLift).toBe(0);
  sampleWorkerGesture('idle', 0, g);
  expect(sampleRecognition(2, 0.9, -0.1, g)).toBe(0);
  expect(g).toEqual(baseline);
});

describe('living gestures on actual authored bodies', () => {
  for (const body of ['masculine', 'feminine']) {
    for (const height of [0.95, 1.08]) {
      for (const kind of ['bake', 'serve', 'garden'] as const) {
        // The baker's street loop ('serve') holds the same tray as 'bake'.
        const task = kind === 'garden' ? 'garden' : 'bake';
        it(`${body}/${height} ${kind} keeps animated palms on the prop and boots planted`, () => {
          const gltf = bodies.get(body)!;
          const scene = clone(gltf.scene);
          const wrapper = new THREE.Group();
          const width = height === 0.95 ? 0.96 : 1.06;
          wrapper.scale.set(width, height, width);
          wrapper.add(scene);
          const mixer = new THREE.AnimationMixer(scene);
          mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-break')!).play();
          mixer.update(0);
          const pose = createSeatedWorkerPose(scene, height, width);
          const gesture = createWorkerGesture(),
            targetGesture = createWorkerGesture();
          const pos = (name: string) =>
            scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
          let firstFeet: THREE.Vector3[] = [];
          let minimum = Infinity,
            maximum = -Infinity;
          let lowestRightPalm = Infinity;
          // One whole loop of each (13.7 s bake, 12.7 s serve, 12.3 s garden), eased as live.
          for (let frame = 0; frame < 60; frame++) {
            sampleWorkerGesture(kind, frame * 0.25, targetGesture);
            easeWorkerGesture(gesture, targetGesture, 0.25);
            pose.applyTask(task, gesture);
            if (!frame) firstFeet = [pos('FootL'), pos('FootR')];
            if (task === 'garden' && frame % 3 === 0) {
              // Leaning in, patting and sitting back all keep the face above
              // the vegetable heads and the shins off the bed's timber face.
              expect(pos('Head').y).toBeGreaterThan(0.72);
              scene.traverse((o) => {
                if ((o as THREE.SkinnedMesh).isSkinnedMesh)
                  (o as THREE.SkinnedMesh).skeleton.update();
              });
              const vertex = new THREE.Vector3();
              scene.traverse((object) => {
                const mesh = object as THREE.SkinnedMesh;
                if (!mesh.isSkinnedMesh || !/Worker_(?:Feet|Legs)/.test(mesh.parent?.name ?? ''))
                  return;
                for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
                  mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
                  if (vertex.y < 0.255)
                    expect(vertex.z + COMMUNITY_ANCHORS.allotmentGardener.position[2]).toBeLessThan(
                      10.395
                    );
                }
              });
            }
            for (const [index, side] of ['L', 'R'].entries()) {
              const palm = pos(`Middle1${side}`).lerp(pos(`Middle2${side}`), 0.5);
              // The prop group takes the same channels (WorkerModel), so a
              // palm on this grip is a palm on the moving tray or trowel.
              const target =
                task === 'bake' || side === 'L'
                  ? workerHeldToolGrip(task, side as 'L' | 'R', gesture, new THREE.Vector3())
                  : new THREE.Vector3(
                      -0.12 + gesture.offX,
                      0.4 + gesture.offY,
                      0.26 + gesture.offZ
                    );
              expect(palm.distanceTo(target)).toBeLessThan(0.012);
              expect(pos(`Foot${side}`).distanceTo(firstFeet[index])).toBeLessThan(0.0001);
              expect(
                scene.getObjectByName(`LowerArm${side}`)!.scale.y,
                `${side} arm at ${frame * 0.25}s`
              ).toBeLessThan(1.05);
              if (side === 'L') {
                minimum = Math.min(minimum, palm.y);
                maximum = Math.max(maximum, palm.y);
              } else lowestRightPalm = Math.min(lowestRightPalm, palm.y);
            }
            pose.restore();
            mixer.update(0.25);
          }
          // The tray is lowered toward the counter; the trowel stabs and levers.
          expect(maximum - minimum).toBeGreaterThan(0.07);
          // The gardener's free hand comes down from the knee to pat the soil.
          if (task === 'garden') expect(lowestRightPalm).toBeLessThan(0.31);
        });
      }
    }
    for (const action of [
      'operate',
      'inspect',
      'repair',
      'sample',
      'supervise',
      'rest',
      'idle',
    ] as const) {
      it(`${body} ${action} moves without accumulating or sliding over 1000 frames`, () => {
        const gltf = bodies.get(body)!;
        const scene = clone(gltf.scene);
        const mixer = new THREE.AnimationMixer(scene);
        const clip =
          action === 'operate'
            ? 'inspect'
            : action === 'rest' || action === 'idle'
              ? 'break'
              : action;
        mixer.clipAction(gltf.animations.find((c) => c.name === `worker-${clip}`)!).play();
        mixer.update(0);
        const pose = createSeatedWorkerPose(scene);
        const gesture = createWorkerGesture();
        const names = ['Hips', 'Abdomen', 'Head', 'FootL', 'FootR', 'LowerArmL', 'LowerArmR'];
        const pos = (name: string) =>
          scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
        const head = scene.getObjectByName('Head')!;
        let maxAngle = 0,
          maxHandTravel = 0;
        const neutral = createWorkerGesture();
        for (let frame = 0; frame < 1000; frame++) {
          const baseline = names.map((n) => scene.getObjectByName(n)!.quaternion.clone());
          if (action === 'rest') pose.apply(0.048, neutral);
          const feet = [pos('FootL'), pos('FootR')];
          const hand = pos('WristL');
          pose.restore();
          sampleWorkerGesture(action === 'rest' ? 'rest' : 'idle', frame / 60, gesture);
          if (action === 'rest') pose.apply(0.048, gesture);
          else if (action === 'idle') pose.applyIdle(gesture);
          else pose.applyWork(action, gesture);
          expect(pos('FootL').distanceTo(feet[0])).toBeLessThan(0.0001);
          expect(pos('FootR').distanceTo(feet[1])).toBeLessThan(0.0001);
          maxHandTravel = Math.max(maxHandTravel, pos('WristL').distanceTo(hand));
          maxAngle = Math.max(maxAngle, head.quaternion.angleTo(baseline[2]));
          expect(head.quaternion.angleTo(baseline[2])).toBeLessThan(0.23);
          pose.restore();
          for (let i = 0; i < names.length; i++)
            expect(scene.getObjectByName(names[i])!.quaternion.toArray()).toEqual(
              baseline[i].toArray()
            );
          mixer.update(1 / 60);
        }
        expect(maxAngle).toBeGreaterThan(0.2);
        if (action !== 'idle') expect(maxHandTravel).toBeGreaterThan(0.005);
      });
    }
  }
  for (const body of ['masculine', 'feminine'])
    it(`${body} courier rests both palms on the cart rail, then straightens, boots untouched`, () => {
      const gltf = bodies.get(body)!;
      const scene = clone(gltf.scene);
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-inspect')!).play();
      mixer.update(0);
      const pose = createSeatedWorkerPose(scene);
      const gesture = createWorkerGesture(),
        targetGesture = createWorkerGesture();
      const pos = (name: string) =>
        scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
      const palm = (side: string) => pos(`Middle1${side}`).lerp(pos(`Middle2${side}`), 0.5);
      let onRail = 0,
        upright = 0;
      for (let frame = 0; frame < 54; frame++) {
        sampleWorkerGesture('cartcheck', frame * 0.25, targetGesture);
        easeWorkerGesture(gesture, targetGesture, 0.25);
        scene.updateMatrixWorld(true);
        const feet = [pos('FootL'), pos('FootR')];
        pose.applyWork('cartcheck', gesture);
        expect(pos('FootL').distanceTo(feet[0])).toBeLessThan(0.0001);
        expect(pos('FootR').distanceTo(feet[1])).toBeLessThan(0.0001);
        for (const side of ['L', 'R'])
          expect(scene.getObjectByName(`LowerArm${side}`)!.scale.y).toBeLessThan(1.05);
        // Leaning in: the held left palm is on the near rail (0.35 m ahead,
        // top 0.82 m), and no palm drops into the cart body below its rail.
        if (gesture.lean > 0.5) {
          const left = palm('L');
          expect(left.distanceTo(new THREE.Vector3(0.22, 0.845, 0.35))).toBeLessThan(0.03);
          for (const side of ['L', 'R'])
            if (palm(side).z > 0.32) expect(palm(side).y).toBeGreaterThan(0.82);
          onRail++;
        }
        if (gesture.lean < 0.05) {
          expect(palm('L').z).toBeLessThan(0.32);
          expect(palm('R').z).toBeLessThan(0.32);
          upright++;
        }
        pose.restore();
        mixer.update(0.25);
      }
      expect(onRail).toBeGreaterThan(10);
      expect(upright).toBeGreaterThan(5);
    });
  for (const body of ['masculine', 'feminine'])
    it(`${body} shopkeeper ticks down the clipboard with the free hand, boots untouched`, () => {
      const gltf = bodies.get(body)!;
      const scene = clone(gltf.scene);
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-inspect')!).play();
      mixer.update(0);
      const pose = createSeatedWorkerPose(scene, 1, 1, undefined, 'clipboard');
      const gesture = createWorkerGesture(),
        targetGesture = createWorkerGesture();
      const pos = (name: string) =>
        scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
      const palm = (side: string) => pos(`Middle1${side}`).lerp(pos(`Middle2${side}`), 0.5);
      let nearest = Infinity,
        farthest = 0;
      const writing = new THREE.Box3();
      for (let frame = 0; frame < 48; frame++) {
        const time = frame * 0.25;
        sampleWorkerGesture('stocktake', time, targetGesture);
        easeWorkerGesture(gesture, targetGesture, 0.25);
        scene.updateMatrixWorld(true);
        const feet = [pos('FootL'), pos('FootR')];
        pose.applyWork('stocktake', gesture);
        expect(pos('FootL').distanceTo(feet[0])).toBeLessThan(0.0001);
        expect(pos('FootR').distanceTo(feet[1])).toBeLessThan(0.0001);
        expect(scene.getObjectByName('LowerArmR')!.scale.y).toBeLessThan(1.05);
        // The board is held close: palm at the lower chest, elbow bent at the
        // ribs, never an arm held out; even the brief point stays bent.
        const shoulderL = pos('UpperArmL'),
          shoulderR = pos('UpperArmR');
        expect(palm('L').z).toBeLessThan(0.22);
        expect(palm('L').y).toBeGreaterThan(0.95);
        expect(palm('L').distanceTo(shoulderL)).toBeLessThan(0.36);
        expect(palm('R').distanceTo(shoulderR)).toBeLessThan(0.42);
        // The writing hand works over the board held in the other palm.
        const gap = palm('R').distanceTo(palm('L'));
        nearest = Math.min(nearest, gap);
        farthest = Math.max(farthest, gap);
        if (targetGesture.offZ < 0.01) writing.expandByPoint(palm('R'));
        pose.restore();
        mixer.update(0.25);
      }
      expect(nearest).toBeLessThan(0.2);
      expect(farthest).toBeLessThan(0.3);
      // Strokes along the lines, not a hand held still.
      expect(writing.max.x - writing.min.x + writing.max.z - writing.min.z).toBeGreaterThan(0.03);
    });
  it('samples finite, staggered, bounded gestures without allocating replacement objects', () => {
    const out = createWorkerGesture();
    for (const kind of [
      'bake',
      'serve',
      'garden',
      'stocktake',
      'cartcheck',
      'rest',
      'idle',
    ] as const) {
      for (const time of [NaN, Infinity, -3, 0, 1, 2, 10, 1e6]) {
        expect(sampleWorkerGesture(kind, time, out)).toBe(out);
        expect(Object.values(out).every(Number.isFinite)).toBe(true);
        expect(Math.abs(out.lookYaw)).toBeLessThanOrEqual(0.22);
      }
      // A fine sweep of two whole loops stays inside reachable, readable bounds.
      for (let time = 0; time < 30; time += 0.05) {
        sampleWorkerGesture(kind, time, out);
        expect(Object.values(out).every(Number.isFinite)).toBe(true);
        expect(Math.abs(out.toolY)).toBeLessThanOrEqual(0.09);
        expect(Math.abs(out.toolZ)).toBeLessThanOrEqual(0.15);
        expect(Math.abs(out.toolPitch)).toBeLessThanOrEqual(0.55);
        expect(Math.abs(out.toolRoll)).toBeLessThanOrEqual(0.5);
        // The courier bends right over her cart; everyone else stays near upright.
        expect(Math.abs(out.lean)).toBeLessThanOrEqual(kind === 'cartcheck' ? 0.6 : 0.25);
        expect(Math.abs(out.twist)).toBeLessThanOrEqual(0.25);
        expect(Math.abs(out.sway)).toBeLessThanOrEqual(0.03);
        expect(Math.abs(out.dip)).toBeLessThanOrEqual(0.03);
        expect(Math.abs(out.lookYaw)).toBeLessThanOrEqual(0.22);
        if (kind === 'rest' || kind === 'idle')
          for (const key of [
            'toolX',
            'toolY',
            'toolZ',
            'toolPitch',
            'toolYaw',
            'toolRoll',
            'lean',
            'twist',
            'sway',
            'dip',
            'offX',
            'offY',
            'offZ',
            'holdX',
            'holdY',
            'holdZ',
          ] as const)
            expect(out[key]).toBe(0);
      }
    }
    const a = { ...sampleWorkerGesture('garden', 1, out) };
    const b = { ...sampleWorkerGesture('garden', 2.731, out) };
    expect(a).not.toEqual(b);
    expect(sampleWorkerGesture('garden', 1, out)).toEqual(a);
  });
});

it('places facial details on actual deformed eye fronts through both authored head rigs', () => {
  for (const body of ['masculine', 'feminine'] as const) {
    const gltf = bodies.get(body)!;
    const scene = clone(gltf.scene),
      mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-idle')!);
    action.play();
    for (const time of [0, 0.4, 1.2]) {
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      const head = scene.getObjectByName('Head')!,
        inverse = head.matrixWorld.clone().invert(),
        box = new THREE.Box3();
      scene.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (
          !mesh.isSkinnedMesh ||
          (mesh.material as THREE.Material).name !== (body === 'masculine' ? 'Eye' : 'Brown')
        )
          return;
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++)
          box.expandByPoint(
            mesh
              .getVertexPosition(i, new THREE.Vector3())
              .applyMatrix4(mesh.matrixWorld)
              .applyMatrix4(inverse)
          );
      });
      const [x, y, z] = WORKER_EYE_CENTRES[body];
      expect(Math.abs(x - (box.min.x + box.max.x) / 2)).toBeLessThan(0.002);
      expect(y).toBeGreaterThan(box.min.y + 0.005);
      expect(y).toBeLessThan(box.max.y - 0.005);
      expect(z).toBeGreaterThan((box.min.z + box.max.z) / 2 + 0.006);
      expect(z).toBeLessThan(box.max.z + 0.004);
    }
  }
});

it.each(['masculine', 'feminine'])(
  '%s greets with a free hand without stretching or moving its held hand and feet',
  (body) => {
    const gltf = bodies.get(body)!;
    const scene = clone(gltf.scene);
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-idle')!).play();
    mixer.update(0);
    const pose = createSeatedWorkerPose(scene);
    const gesture = createWorkerGesture();
    const position = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    let min = Infinity,
      max = -Infinity;
    for (let frame = 0; frame < 240; frame++) {
      const t = frame / 20;
      sampleWorkerGesture('idle', t, gesture);
      pose.applyIdle(gesture);
      const fixed = ['WristL', 'FootL', 'FootR'].map(position);
      pose.restore();
      sampleWorkerGesture('greet', t, gesture);
      pose.applyIdle(gesture);
      ['WristL', 'FootL', 'FootR'].forEach((name, index) => {
        expect(position(name).distanceTo(fixed[index])).toBeLessThan(0.000001);
      });
      expect(scene.getObjectByName('LowerArmR')!.scale.y).toBeLessThan(1.05);
      const y = position('WristR').y;
      min = Math.min(min, y);
      max = Math.max(max, y);
      pose.restore();
      expect(scene.getObjectByName('LowerArmR')!.scale.y).toBeCloseTo(1, 6);
    }
    expect(max - min).toBeGreaterThan(0.25);
  }
);

it('greeting has a quiet dwell and resets fully when another activity takes over', () => {
  const gesture = createWorkerGesture();
  expect(sampleWorkerGesture('greet', 1, gesture).greetingLift).toBe(1);
  for (const t of [0, 2.1, 4, 8.99, 9])
    expect(sampleWorkerGesture('greet', t, gesture).greetingLift).toBe(0);
  for (const t of [9.2, 18.2, 27.2, 100])
    expect(sampleWorkerGesture('greet', t, gesture).greetingLift).toBe(0);
  for (const activity of ['bake', 'garden', 'rest', 'idle'] as const) {
    sampleWorkerGesture(activity, 1, gesture);
    expect(gesture.greetingLift).toBe(0);
    expect(gesture.greetingWave).toBe(0);
  }
});

describe('declared gloves on the original skinned hands', () => {
  for (const body of ['masculine', 'feminine']) {
    it(`${body} retains every original triangle and deformation with smooth cuff colour`, () => {
      const scene = clone(bodies.get(body)!.scene);
      let source: THREE.SkinnedMesh | undefined;
      scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (
          m.isSkinnedMesh &&
          m.parent?.name.includes('Worker_Body') &&
          !Array.isArray(m.material) &&
          m.material.name === 'Skin'
        )
          source = m;
      });
      expect(source).toBeDefined();
      const original = source!.geometry,
        skin = new THREE.Color('#b77d60'),
        glove = new THREE.Color('#435365');
      const dressed = dressWorkerHands(original, source!.skeleton, skin, glove)!;
      expect(dressed).not.toBeNull();
      expectSameArray(Array.from(dressed.index!.array), Array.from(original.index!.array));
      for (const name of Object.keys(original.attributes)) {
        expectSameArray(
          Array.from(dressed.getAttribute(name).array),
          Array.from(original.getAttribute(name).array)
        );
        expect(dressed.getAttribute(name)).not.toBe(original.getAttribute(name));
      }
      expect(original.hasAttribute('color')).toBe(false);
      const colours = dressed.getAttribute('color'),
        tint = new THREE.Color(glove.r / skin.r, glove.g / skin.g, glove.b / skin.b);
      let bare = 0,
        full = 0,
        blended = 0;
      for (let i = 0; i < colours.count; i++) {
        const c = colours.getX(i);
        if (Math.abs(c - 1) < 1e-6) bare++;
        else if (Math.abs(c - tint.r) < 1e-6) full++;
        else blended++;
        for (let j = 0; j < 3; j++) expect(Number.isFinite(colours.getComponent(i, j))).toBe(true);
      }
      expect(bare).toBeGreaterThan(200);
      expect(full).toBeGreaterThan(500);
      expect(blended).toBeGreaterThan(20);
      const hand = new THREE.SkinnedMesh(dressed, new THREE.MeshStandardMaterial());
      hand.bindMode = source!.bindMode;
      hand.bind(source!.skeleton, source!.bindMatrix);
      hand.bindMatrixInverse.copy(source!.bindMatrixInverse);
      source!.parent!.add(hand);
      const mixer = new THREE.AnimationMixer(scene);
      mixer
        .clipAction(bodies.get(body)!.animations.find((c) => c.name === 'worker-repair')!)
        .play();
      const actual = new THREE.Vector3(),
        expected = new THREE.Vector3();
      for (const dt of [0, 0.2, 0.4]) {
        mixer.update(dt);
        scene.updateMatrixWorld(true);
        source!.skeleton.update();
        for (let i = 0; i < dressed.index!.count; i += 19) {
          const vertex = dressed.index!.getX(i);
          expect(
            hand
              .getVertexPosition(vertex, actual)
              .distanceTo(source!.getVertexPosition(vertex, expected))
          ).toBeLessThan(1e-9);
        }
      }
      dressed.dispose();
      (hand.material as THREE.Material).dispose();
    });
  }
  it('leaves unknown or unskinned exports complete rather than guessing', () => {
    expect(
      dressWorkerHands(
        new THREE.BoxGeometry(),
        new THREE.Skeleton(),
        new THREE.Color('#b77d60'),
        new THREE.Color('#435365')
      )
    ).toBeNull();
  });
});

describe('subtle walking glances on the actual rigs', () => {
  for (const body of ['masculine', 'feminine']) {
    it(`${body} glances without touching stride/boots/palms and restores the incoming pose`, () => {
      const gltf = bodies.get(body)!,
        scene = clone(gltf.scene),
        mixer = new THREE.AnimationMixer(scene);
      const action = mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-walk')!);
      action.play();
      const pose = createSeatedWorkerPose(scene, 1),
        gesture = createWorkerGesture(),
        head = scene.getObjectByName('Head')!;
      let glances = 0;
      for (let frame = 0; frame < 240; frame++) {
        pose.restore();
        mixer.update(1 / 30);
        scene.updateMatrixWorld(true);
        const before = head.quaternion.clone();
        const contacts = ['FootL', 'FootR', 'WristL', 'WristR'].map((n) =>
          scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())
        );
        sampleWorkerGesture('idle', frame / 30, gesture);
        pose.applyWalkingLook(gesture);
        if (head.quaternion.angleTo(before) > 0.01) glances++;
        ['FootL', 'FootR', 'WristL', 'WristR'].forEach((n, i) =>
          expect(
            scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()).distanceTo(contacts[i])
          ).toBeLessThan(1e-9)
        );
        expect(head.quaternion.angleTo(before)).toBeLessThan(0.09);
        pose.restore();
        expect(head.quaternion.angleTo(before)).toBeLessThan(1e-7);
      }
      expect(glances).toBeGreaterThan(50);
    });
  }
});

describe('actual private eye closure and task attention', () => {
  for (const body of ['masculine', 'feminine'] as const) {
    it(`${body} closes the actual eye surface, restores exact vertices and preserves cached eyes`, () => {
      const original = bodies.get(body)!;
      const scene = clone(original.scene);
      const neighbour = clone(original.scene);
      const eyes: THREE.SkinnedMesh[] = [];
      scene.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (
          mesh.isSkinnedMesh &&
          mesh.parent?.name.includes('Worker_Head') &&
          !Array.isArray(mesh.material) &&
          mesh.material.name === (body === 'masculine' ? 'Eye' : 'Brown')
        )
          eyes.push(mesh);
      });
      expect(eyes).toHaveLength(1);
      const eye = eyes[0];
      const source = eye.geometry;
      const borrowedArray = Array.from(source.attributes.position.array);
      const borrowedPositions = Array.from({ length: source.attributes.position.count }, (_, i) => [
        source.attributes.position.getX(i),
        source.attributes.position.getY(i),
        source.attributes.position.getZ(i),
      ]).flat();
      // The renderer renames its private surface materials before preparing eyes.
      eye.material = (eye.material as THREE.Material).clone();
      eye.material.name += `-${body}`;
      const blink = createWorkerEyeBlink(scene, body);
      expect(eye.geometry).not.toBe(source);
      expect(eye.geometry.attributes.position.count).toBe(48);
      const position = new THREE.Vector3();
      const intoHead = scene.getObjectByName('Head')!.matrixWorld.clone().invert();
      const bounds = () => {
        const bounds = new THREE.Box3();
        scene.updateMatrixWorld(true);
        eye.skeleton.update();
        for (let i = 0; i < 48; i++) {
          eye.getVertexPosition(i, position);
          position.applyMatrix4(eye.matrixWorld).applyMatrix4(intoHead);
          bounds.expandByPoint(position);
        }
        return bounds;
      };
      const openBounds = bounds();
      const openHeight = openBounds.max.y - openBounds.min.y;
      blink.apply(1);
      const closedBounds = bounds();
      expect((closedBounds.max.y - closedBounds.min.y) / openHeight).toBeCloseTo(0.08, 4);
      const centre = WORKER_EYE_CENTRES[body][1];
      const openCentre = (openBounds.max.y + openBounds.min.y) / 2;
      expect((closedBounds.max.y + closedBounds.min.y) / 2).toBeCloseTo(
        centre + (openCentre - centre) * 0.08,
        5
      );
      for (const axis of ['x', 'z'] as const) {
        expect(closedBounds.min[axis]).toBeCloseTo(openBounds.min[axis], 5);
        expect(closedBounds.max[axis]).toBeCloseTo(openBounds.max[axis], 5);
      }
      const closed = Array.from(eye.geometry.attributes.position.array);
      blink.apply(1);
      expectSameArray(Array.from(eye.geometry.attributes.position.array), closed);
      blink.apply(0);
      expectSameArray(Array.from(eye.geometry.attributes.position.array), borrowedPositions);
      expectSameArray(Array.from(source.attributes.position.array), borrowedArray);
      let neighbourEye: THREE.Mesh | undefined;
      neighbour.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry === source)
          neighbourEye = o as THREE.Mesh;
      });
      expect(neighbourEye?.geometry).toBe(source);
      blink.dispose();
      expect(eye.geometry).toBe(source);
      (eye.material as THREE.Material).dispose();
    });
  }
  it('leaves long open-eye dwells and bounded staggered closures', () => {
    let closed = 0;
    for (let frame = 0; frame < 1730; frame++) {
      const value = sampleWorkerBlink(frame / 100);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      if (value > 0) closed++;
    }
    expect(closed).toBeGreaterThan(50);
    expect(closed).toBeLessThan(80);
    expect(sampleWorkerBlink(1.755)).toBe(1);
    expect(sampleWorkerBlink(0)).toBe(0);
    expect(sampleWorkerBlink(Number.NaN)).toBe(0);
    expect(sampleWorkerBlink(1.755 + 1.731)).toBe(0);
  });
  it('looks toward held work and pauses gardening without decoupling the tool offsets', () => {
    const gesture = createWorkerGesture();
    for (const kind of ['inspect', 'sample', 'repair', 'operate', 'supervise', 'bake'] as const) {
      sampleWorkerGesture(kind, 0, gesture);
      expect(gesture.lookPitch).toBeGreaterThan(0.04);
    }
    sampleWorkerGesture('idle', 0, gesture);
    expect(gesture.lookPitch).toBe(0);
    // Gardener: stab in (blade down, pitched forward), lever up (pitched
    // back), pat with the free hand while the trowel rests, then sit back
    // with the trowel lifted out of the soil.
    sampleWorkerGesture('garden', 2.5, gesture);
    expect(gesture.toolY).toBeLessThan(-0.02);
    expect(gesture.toolPitch).toBeGreaterThan(0.25);
    expect(gesture.lean).toBeGreaterThan(0.04);
    sampleWorkerGesture('garden', 3.2, gesture);
    expect(gesture.toolY).toBeGreaterThan(0.05);
    expect(gesture.toolPitch).toBeLessThan(-0.35);
    sampleWorkerGesture('garden', 8, gesture);
    expect(gesture.offY).toBeLessThan(-0.05);
    expect(gesture.offZ).toBeGreaterThan(0.15);
    expect(Math.abs(gesture.toolY)).toBeLessThan(0.001);
    sampleWorkerGesture('garden', 10.8, gesture);
    expect(gesture.lean).toBeLessThan(-0.05);
    expect(gesture.toolY).toBeGreaterThan(0.05);
    expect(gesture.offY).toBeCloseTo(0, 10);
    // Baker: carry quietly, lean in and lower the tray toward the counter,
    // then turn with it to offer it; the tray turns with the shoulders.
    sampleWorkerGesture('bake', 0.5, gesture);
    expect(Math.abs(gesture.toolY)).toBeLessThanOrEqual(0.006);
    expect(gesture.lean).toBe(0);
    sampleWorkerGesture('bake', 4.5, gesture);
    expect(gesture.toolY).toBeLessThan(-0.06);
    expect(gesture.toolZ).toBeGreaterThan(0.08);
    expect(gesture.lean).toBeGreaterThan(0.15);
    expect(gesture.lookPitch).toBeGreaterThan(0.2);
    sampleWorkerGesture('bake', 10.2, gesture);
    expect(Math.abs(gesture.twist)).toBeGreaterThan(0.15);
    expect(gesture.toolYaw).toBe(gesture.twist);
    expect(Math.sign(gesture.lookYaw)).toBe(Math.sign(gesture.twist));
    // The street loop offers the tray out to the side and tidies it close in.
    sampleWorkerGesture('serve', 3.5, gesture);
    expect(Math.abs(gesture.twist)).toBeGreaterThan(0.15);
    expect(gesture.toolZ).toBeGreaterThan(0.08);
    sampleWorkerGesture('serve', 8, gesture);
    expect(gesture.twist).toBeCloseTo(0, 6);
    expect(gesture.toolZ).toBeLessThan(0);
    expect(gesture.lookPitch).toBeGreaterThan(0.2);
    // The courier leans over the cart, then straightens to dust her hands off.
    sampleWorkerGesture('cartcheck', 2, gesture);
    expect(gesture.lean).toBeGreaterThan(0.5);
    expect(gesture.holdY).toBeCloseTo(0, 6);
    sampleWorkerGesture('cartcheck', 11, gesture);
    expect(gesture.lean).toBeLessThan(0.05);
    expect(gesture.holdY).toBeGreaterThan(0.12);
    const civilians = [
      'village-gardener',
      'village-shopkeeper',
      'village-neighbour',
      'village-cyclist',
      'bus-arriving',
      'bus-departing',
    ];
    expect(
      new Set(civilians.map((id) => getWorkerAppearance('Resident', '', id).pantsColor)).size
    ).toBeGreaterThan(2);
    // The mill's navy, after some washes (C7).
    expect(getWorkerAppearance('Operator', '', 'w3').pantsColor).toBe('#476284');
  });
});

it.each(['masculine', 'feminine'])(
  '%s soft face finish preserves real topology and skin deformation',
  (body) => {
    const scene = clone(bodies.get(body)!.scene);
    let mesh: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        m.isSkinnedMesh &&
        m.parent?.name.includes('Worker_Head') &&
        !Array.isArray(m.material) &&
        m.material.name === 'Skin'
      )
        mesh = m;
    });
    const source = mesh!.geometry,
      normal = source.getAttribute('normal');
    const finished = softenWorkerFaceNormals(source)!;
    expect(finished).not.toBe(source);
    expectSameArray(finished.index!.array, source.index!.array);
    for (const name of Object.keys(source.attributes).filter((name) => name !== 'normal'))
      expectSameArray(finished.getAttribute(name).array, source.getAttribute(name).array);
    const a = new THREE.Vector3(),
      b = new THREE.Vector3();
    let changed = 0;
    for (let i = 0; i < normal.count; i++) {
      a.fromBufferAttribute(normal, i).normalize();
      b.fromBufferAttribute(finished.getAttribute('normal'), i);
      expect(b.length()).toBeCloseTo(1, 5);
      expect(a.angleTo(b)).toBeLessThan(Math.PI / 4);
      if (a.distanceTo(b) > 0.001) changed++;
    }
    expect(changed).toBeGreaterThan(20);
    const before = normal.array.slice();
    mesh!.geometry = finished;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(bodies.get(body)!.animations.find((c) => c.name === 'worker-inspect')!).play();
    for (let frame = 0; frame < 20; frame++) {
      mixer.update(0.05);
      scene.updateMatrixWorld(true);
      for (let i = 0; i < source.getAttribute('position').count; i++) {
        mesh!.geometry = source;
        mesh!.getVertexPosition(i, a);
        mesh!.geometry = finished;
        mesh!.getVertexPosition(i, b);
        expect(a.distanceTo(b)).toBe(0);
      }
    }
    expectSameArray(normal.array, before);
    finished.dispose();
  }
);

it('standing posture settles include quiet dwells and never leak into work or seated rest', () => {
  const gesture = createWorkerGesture();
  expect(sampleWorkerGesture('idle', 4, gesture).idleSettle).toBeCloseTo(0.018);
  expect(sampleWorkerGesture('idle', 13, gesture).idleSettle).toBeCloseTo(-0.0117);
  for (const t of [0, 1, 8, 9, 16, 19.7])
    expect(sampleWorkerGesture('idle', t, gesture).idleSettle).toBeCloseTo(0);
  for (const kind of [
    'rest',
    'operate',
    'inspect',
    'sample',
    'supervise',
    'repair',
    'radio',
    'garden',
    'bake',
  ] as const)
    expect(sampleWorkerGesture(kind, 4, gesture).idleSettle).toBe(0);
  expect(sampleWorkerGesture('greet', 4, gesture).idleSettle).toBeCloseTo(0.018);
});

it.each(['masculine', 'feminine'])(
  '%s standing settles retain boots and restore the incoming rig',
  (body) => {
    const gltf = bodies.get(body)!,
      scene = clone(gltf.scene),
      mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-idle')!).play();
    const pose = createSeatedWorkerPose(scene),
      gesture = createWorkerGesture();
    const abdomen = scene.getObjectByName('Abdomen')!,
      point = new THREE.Vector3();
    let largest = 0;
    for (let frame = 0; frame < 480; frame++) {
      mixer.update(1 / 24);
      scene.updateMatrixWorld(true);
      sampleWorkerGesture('idle', frame / 24, gesture);
      const feet = ['FootL', 'FootR'].map((n) =>
        scene.getObjectByName(n)!.getWorldPosition(point).clone()
      );
      const incoming = abdomen.quaternion.clone(),
        settle = gesture.idleSettle;
      gesture.idleSettle = 0;
      pose.applyIdle(gesture);
      const control = abdomen.quaternion.clone();
      pose.restore();
      gesture.idleSettle = settle;
      pose.applyIdle(gesture);
      largest = Math.max(largest, control.angleTo(abdomen.quaternion));
      expect(abdomen.userData.workerIdleSettle).toBe(settle);
      ['FootL', 'FootR'].forEach((n, i) =>
        expect(scene.getObjectByName(n)!.getWorldPosition(point).distanceTo(feet[i])).toBeLessThan(
          0.000001
        )
      );
      pose.restore();
      expect(abdomen.quaternion.angleTo(incoming)).toBeLessThan(0.000001);
    }
    expect(largest).toBeGreaterThan(0.015);
    expect(largest).toBeLessThan(0.019);
  }
);

it('holds discrete glances, returns to neutral and leaves a real quiet work interval', () => {
  const g = createWorkerGesture();
  const a = { ...sampleWorkerGesture('idle', 2.2, g) },
    b = { ...sampleWorkerGesture('idle', 2.8, g) };
  expect(a.lookYaw).toBe(0.22);
  expect(b.lookYaw).toBe(a.lookYaw);
  expect(b.lookPitch).toBe(a.lookPitch);
  for (const time of [0, 5, 7, 14, 16.899]) {
    sampleWorkerGesture('idle', time, g);
    expect(g.lookYaw).toBeCloseTo(0, 8);
    expect(g.lookPitch).toBeCloseTo(0, 8);
  }
  expect(sampleWorkerGesture('idle', 10, g).lookYaw).toBeLessThan(-0.15);
  for (const time of [6.1, 7, 8, 9.7]) {
    sampleWorkerGesture('inspect', time, g);
    expect(g.workStroke).toBeCloseTo(0, 8);
    expect(g.workCheck).toBeCloseTo(0, 8);
  }
  expect(Math.abs(sampleWorkerGesture('inspect', 2, g).workStroke)).toBeGreaterThan(0.1);
});

it('gives actual work roles distinct bounded cadences and retains their shared quiet dwell', () => {
  const g = createWorkerGesture();
  const profiles = new Map<string, number[]>();
  for (const kind of ['repair', 'sample', 'inspect', 'supervise', 'operate'] as const) {
    const points: number[] = [];
    for (let i = 0; i <= 196; i++) {
      const t = i * 0.05;
      sampleWorkerGesture(kind, t, g);
      const limit =
        kind === 'inspect' ? 0.45 : kind === 'supervise' ? 0.4 : kind === 'operate' ? 0.7 : 1;
      expect(Math.abs(g.workStroke)).toBeLessThanOrEqual(limit);
      expect(Math.abs(g.workCheck)).toBeLessThanOrEqual(1);
      if (t > 6 && t < 9.8) {
        expect(g.workStroke).toBeCloseTo(0, 8);
        expect(g.workCheck).toBeCloseTo(0, 8);
      }
      points.push(g.workStroke);
    }
    expect(sampleWorkerGesture(kind, 2.75, g)).toEqual(
      sampleWorkerGesture(kind, 2.75, createWorkerGesture())
    );
    profiles.set(kind, points);
  }
  expect(new Set([...profiles.values()].map((p) => JSON.stringify(p))).size).toBe(5);
});

it('eases the same finite gesture object with frame-rate-independent settling and exact paused targets', () => {
  const target = sampleWorkerGesture('garden', 2.5, createWorkerGesture());
  target.lookPitch = 0.16;
  target.greetingLift = 1;
  const a = createWorkerGesture(),
    b = createWorkerGesture();
  expect(easeWorkerGesture(a, target, 1 / 60)).toBe(a);
  expect(a.lookPitch).toBeGreaterThan(0);
  expect(a.lookPitch).toBeLessThan(0.04);
  expect(a.toolZ / a.toolY).toBeCloseTo(target.toolZ / target.toolY, 10);
  for (let i = 1; i < 60; i++) easeWorkerGesture(a, target, 1 / 60);
  for (let i = 0; i < 30; i++) easeWorkerGesture(b, target, 1 / 30);
  for (const key of Object.keys(a) as Array<keyof typeof a>) expect(a[key]).toBeCloseTo(b[key], 10);
  const before = { ...a };
  easeWorkerGesture(a, target, NaN);
  expect(a).toEqual(before);
  easeWorkerGesture(a, createWorkerGesture(), 0, true);
  expect(a).toEqual(createWorkerGesture());
});
for (const body of ['masculine', 'feminine'] as const) {
  it(`${body} face colour follows actual Head bind space without painting cached skin or geometry`, () => {
    const original = bodies.get(body)!;
    const scene = clone(original.scene);
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!;
    let face: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        m.isSkinnedMesh &&
        m.parent?.name.includes('Worker_Head') &&
        !Array.isArray(m.material) &&
        m.material.name === 'Skin'
      )
        face = m;
    });
    const geometry = face!.geometry,
      originalPositions = geometry.getAttribute('position').array.slice();
    const colours = createWorkerFaceColours(face!, head, body)!;
    expect(colours.count).toBe(geometry.getAttribute('position').count);
    let warm = 0;
    for (let i = 0; i < colours.count; i++) {
      expect(colours.getX(i)).toBeGreaterThanOrEqual(0.9749);
      expect(colours.getX(i)).toBeLessThanOrEqual(1.0451);
      expect(colours.getZ(i)).toBeGreaterThanOrEqual(0.9099);
      if (colours.getX(i) - colours.getY(i) > 0.025) warm++;
    }
    expect(warm).toBeGreaterThan(20);
    scene.position.set(13, 4, -7);
    scene.rotation.y = 0.8;
    scene.updateMatrixWorld(true);
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(original.animations.find((c) => c.name === 'worker-inspect')!).play();
    mixer.update(0.45);
    scene.updateMatrixWorld(true);
    const moved = createWorkerFaceColours(face!, head, body)!;
    for (let i = 0; i < colours.array.length; i++)
      expect(moved.array[i]).toBeCloseTo(colours.array[i], 6);
    expect(geometry.getAttribute('color')).toBeUndefined();
    expectSameArray(geometry.getAttribute('position').array, originalPositions);
  });
  it(`${body} workwear finish keeps original topology, creases and cached normals`, () => {
    const scene = clone(bodies.get(body)!.scene);
    let changed = 0,
      regions = 0;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        !m.isSkinnedMesh ||
        !m.parent?.name.includes('Worker_Body') ||
        Array.isArray(m.material) ||
        ![
          'Skin',
          'LightBrown',
          'White',
          'Brown',
          'Brown_02',
          'Brown2',
          'Worker_Vest',
          'Worker_Yellow',
        ].includes(m.material.name)
      )
        return;
      const source = m.geometry,
        before = source.getAttribute('normal').array.slice();
      const finish = softenWorkerFaceNormals(source)!;
      regions++;
      expectSameArray(finish.index!.array, source.index!.array);
      for (const key of Object.keys(source.attributes).filter((k) => k !== 'normal'))
        expectSameArray(finish.getAttribute(key).array, source.getAttribute(key).array);
      const n = finish.getAttribute('normal'),
        old = source.getAttribute('normal');
      const a = new THREE.Vector3(),
        b = new THREE.Vector3();
      for (let i = 0; i < n.count; i++) {
        a.fromBufferAttribute(old, i).normalize();
        b.fromBufferAttribute(n, i);
        expect(b.length()).toBeCloseTo(1, 5);
        expect(a.angleTo(b)).toBeLessThan(Math.PI / 4);
        if (a.distanceTo(b) > 0.001) changed++;
      }
      expectSameArray(source.getAttribute('normal').array, before);
      finish.dispose();
    });
    expect(regions).toBeGreaterThan(3);
    expect(changed).toBeGreaterThan(20);
  });
}

describe('authored finger articulation', () => {
  for (const body of ['masculine', 'feminine']) {
    it(`${body} curls distal joints while preserving palm, wrist, feet and original assets`, () => {
      const asset = bodies.get(body)!,
        scene = clone(asset.scene);
      const mixer = new THREE.AnimationMixer(scene);
      mixer.clipAction(asset.animations.find((c) => c.name === 'worker-inspect')!).play();
      mixer.setTime(0.3);
      scene.updateMatrixWorld(true);
      const pose = createWorkerHandPose(scene, asset.animations);
      expect(pose.jointCount).toBe(20);
      const stableNames = ['WristL', 'WristR', 'Middle1L', 'Middle2L', 'Index1L', 'FootL', 'FootR'];
      const stable = stableNames.map((n) =>
        scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())
      );
      const finger = scene.getObjectByName('Middle4L')!,
        wrist = scene.getObjectByName('WristL')!;
      const distance = () =>
        finger
          .getWorldPosition(new THREE.Vector3())
          .distanceTo(wrist.getWorldPosition(new THREE.Vector3()));
      const beforeDistance = distance();
      const before = scene.getObjectByName('Index2L')!.quaternion.clone();
      const source = asset.scene.getObjectByName('Index2L')!.quaternion.clone();
      const motion = {
        activity: 'working' as const,
        enabled: false,
        seated: false,
        groundSpeed: 0,
        phase: 0,
      };
      const gesture = sampleWorkerGesture('repair', 2, createWorkerGesture());
      pose.apply(motion, 'wrench', gesture);
      scene.updateMatrixWorld(true);
      expect(distance()).toBeLessThan(beforeDistance - 0.003);
      expect(scene.getObjectByName('Index2L')!.quaternion.angleTo(before)).toBeGreaterThan(0.25);
      stableNames.forEach((n, i) =>
        expect(
          scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()).distanceTo(stable[i])
        ).toBeLessThan(1e-7)
      );
      expect(asset.scene.getObjectByName('Index2L')!.quaternion.toArray()).toEqual(
        source.toArray()
      );
      const other = clone(asset.scene);
      expect(other.getObjectByName('Index2L')!.quaternion.toArray()).toEqual(source.toArray());
      const held = scene.getObjectByName('Index2L')!.quaternion.clone();
      for (let i = 0; i < 12; i++) {
        pose.restore();
        pose.apply(motion, 'wrench', gesture, 100);
        expect(scene.getObjectByName('Index2L')!.quaternion.toArray()).toEqual(held.toArray());
      }
      pose.restore();
      expect(scene.getObjectByName('Index2L')!.quaternion.toArray()).toEqual(before.toArray());
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    });

    it(`${body} distinguishes holds, releases greetings and leaves both locomotion clips exact`, () => {
      const asset = bodies.get(body)!,
        scene = clone(asset.scene),
        pose = createWorkerHandPose(scene, asset.animations);
      const motion = {
        activity: 'working' as 'working' | 'idle' | 'walking',
        enabled: false,
        seated: false,
        groundSpeed: 0,
        phase: 0,
        cycling: false,
      };
      const gesture = createWorkerGesture(),
        finger = scene.getObjectByName('Index2L')!,
        original = finger.quaternion.clone();
      const angle = (tool: 'wrench' | 'clipboard' | 'bread-tray') => {
        pose.restore();
        pose.apply(motion, tool, gesture);
        return finger.quaternion.angleTo(original);
      };
      const wrench = angle('wrench'),
        clipboard = angle('clipboard'),
        bread = angle('bread-tray');
      expect(wrench).toBeGreaterThan(clipboard);
      expect(clipboard).toBeGreaterThan(bread);
      pose.restore();
      motion.activity = 'idle';
      gesture.greetingLift = 1;
      const right = scene.getObjectByName('Index2R')!,
        rightBefore = right.quaternion.clone();
      pose.apply(motion, 'none', gesture);
      expect(right.quaternion.toArray()).toEqual(rightBefore.toArray());
      pose.restore();
      gesture.greetingLift = 0;
      motion.cycling = true;
      pose.apply(motion, 'none', gesture);
      expect(finger.quaternion.angleTo(original)).toBeGreaterThan(clipboard);
      pose.restore();
      motion.cycling = false;
      motion.activity = 'walking';
      const mixer = new THREE.AnimationMixer(scene);
      for (const name of ['worker-walk', 'worker-run']) {
        mixer.stopAllAction();
        mixer.clipAction(asset.animations.find((c) => c.name === name)!).play();
        mixer.setTime(0.35);
        scene.updateMatrixWorld(true);
        const before = new Map<string, number[]>();
        scene.traverse((o) => before.set(o.name, o.quaternion.toArray()));
        pose.apply(motion, 'none', gesture, 1 / 60);
        scene.traverse((o) => expect(o.quaternion.toArray()).toEqual(before.get(o.name)));
        pose.restore();
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      const cadence = (hz: number) => {
        const root = clone(asset.scene),
          p = createWorkerHandPose(root, asset.animations);
        motion.activity = 'idle';
        motion.enabled = true;
        p.apply(motion, 'none', gesture);
        p.restore();
        motion.activity = 'working';
        for (let i = 0; i < hz; i++) {
          p.restore();
          p.apply(motion, 'wrench', gesture, 1 / hz);
        }
        const q = root.getObjectByName('Index2L')!.quaternion.clone();
        p.restore();
        return q;
      };
      expect(cadence(24).angleTo(cadence(60))).toBeLessThan(1e-7);
    });
  }
  it('leaves incomplete or clip-less rigs unchanged', () => {
    const root = new THREE.Group();
    const pose = createWorkerHandPose(root, []);
    expect(pose.jointCount).toBe(0);
    pose.apply(
      { activity: 'idle', enabled: true, seated: false, groundSpeed: 0, phase: 0 },
      'none',
      createWorkerGesture(),
      1 / 60
    );
    pose.restore();
    expect(root.quaternion.toArray()).toEqual([0, 0, 0, 1]);
  });
});

for (const body of ['masculine', 'feminine']) {
  it(`${body} replaces only scalp triangles while keeping real brow vertices and skin bindings`, () => {
    const scene = clone(bodies.get(body)!.scene);
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!;
    let checked = false;
    scene.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh;
      if (
        !mesh.isSkinnedMesh ||
        Array.isArray(mesh.material) ||
        mesh.material.name !== (body === 'masculine' ? 'Eyebrows' : 'DarkBrown')
      )
        return;
      const source = mesh.geometry,
        oldIndex = source.index?.array.slice();
      const brows = retainWorkerBrows(mesh, head)!;
      expect(brows).toBeTruthy();
      expect(brows.index!.count).toBeGreaterThan(12);
      expect(brows.index!.count).toBeLessThan(
        (source.index?.count ?? source.attributes.position.count) / 2
      );
      for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) {
        expectSameArray(brows.getAttribute(name).array, source.getAttribute(name).array);
      }
      expectSameArray(source.index?.array, oldIndex);
      const inverse = head.matrixWorld.clone().invert(),
        p = new THREE.Vector3();
      const ids = new Set(Array.from(brows.index!.array));
      expect(ids.size).toBe(body === 'masculine' ? 48 : 80);
      for (const id of ids) {
        p.fromBufferAttribute(brows.attributes.position, id);
        mesh.applyBoneTransform(id, p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
        expect(p.y).toBeLessThan(0.16);
        expect(p.z).toBeGreaterThan(0.05);
      }
      // Selection is a whole-triangle centroid contract; an edge vertex may
      // extend behind the front threshold while preserving the original brow.
      const centre = new THREE.Vector3();
      for (let i = 0; i < brows.index!.count; i += 3) {
        centre.set(0, 0, 0);
        for (let c = 0; c < 3; c++) {
          p.fromBufferAttribute(brows.attributes.position, brows.index!.getX(i + c));
          mesh
            .applyBoneTransform(brows.index!.getX(i + c), p)
            .applyMatrix4(mesh.matrixWorld)
            .applyMatrix4(inverse);
          centre.add(p);
        }
        centre.divideScalar(3);
        expect(centre.y).toBeLessThan(0.142);
        expect(centre.z).toBeGreaterThan(0.08);
      }
      brows.dispose();
      checked = true;
    });
    expect(checked).toBe(true);
  });
}

it('eases the stationary garden-to-idle pelvis without an upward snap', () => {
  for (const body of ['masculine', 'feminine']) {
    const gltf = bodies.get(body)!;
    const scene = clone(gltf.scene);
    const mixer = new THREE.AnimationMixer(scene);
    const work = mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-break')!).play();
    const idle = mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-idle')!).play();
    work.setEffectiveWeight(1);
    idle.setEffectiveWeight(0);
    mixer.update(0);
    const pose = createSeatedWorkerPose(scene);
    const gesture = createWorkerGesture();
    pose.applyGarden(true, gesture, 0, true);
    const hips = scene.getObjectByName('Hips')!;
    const before = hips.getWorldPosition(new THREE.Vector3()).y;
    pose.restore();
    work.setEffectiveWeight(Math.exp(-11 / 60));
    idle.setEffectiveWeight(1 - Math.exp(-11 / 60));
    mixer.update(1 / 60);
    pose.applyGarden(false, gesture, 1 / 60);
    const step = hips.getWorldPosition(new THREE.Vector3()).y - before;
    console.info('garden exit first-frame pelvis metres', body, step);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(0.045);
  }
});

it('keeps real garden feet planted and chains unstretched through rise, pause and return', () => {
  for (const body of ['masculine', 'feminine'])
    for (const height of [0.95, 1.08]) {
      const gltf = bodies.get(body)!;
      const scene = clone(gltf.scene);
      const wrapper = new THREE.Group();
      const width = height === 0.95 ? 0.96 : 1.06;
      wrapper.scale.set(width, height, width);
      wrapper.add(scene);
      const mixer = new THREE.AnimationMixer(scene);
      const work = mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-break')!).play();
      const idle = mixer.clipAction(gltf.animations.find((c) => c.name === 'worker-idle')!).play();
      work.setEffectiveWeight(1);
      idle.setEffectiveWeight(0);
      mixer.update(0);
      const pose = createSeatedWorkerPose(scene, height, width);
      const gesture = createWorkerGesture();
      pose.applyGarden(true, gesture, 0, true);
      const pos = (name: string) =>
        scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
      let previousY = pos('Hips').y;
      let worstChain = '';
      let weight = 1,
        maxStep = 0,
        maxStretch = 0,
        maxFootError = 0,
        minSole = Infinity;
      let furthestLow = -Infinity,
        maxGripError = 0;
      const vertex = new THREE.Vector3();
      for (let frame = 0; frame < 240; frame++) {
        const working = frame >= 120;
        pose.restore();
        weight = THREE.MathUtils.damp(weight, working ? 1 : 0, 11, 1 / 60);
        work.setEffectiveWeight(weight);
        idle.setEffectiveWeight(1 - weight);
        mixer.update(1 / 60);
        pose.applyGarden(working, gesture, 1 / 60);
        const y = pos('Hips').y;
        maxStep = Math.max(maxStep, Math.abs(y - previousY));
        previousY = y;
        for (const side of ['L', 'R']) {
          const sign = side === 'L' ? 1 : -1;
          maxFootError = Math.max(
            maxFootError,
            pos(`Foot${side}`).distanceTo(new THREE.Vector3(sign * 0.15, 0.028, -0.1))
          );
          for (const kind of ['LowerLeg', 'LowerArm']) {
            const stretch = scene.getObjectByName(`${kind}${side}`)!.scale.y;
            if (stretch > maxStretch) {
              maxStretch = stretch;
              worstChain = `${kind}${side}/frame${frame}/hips${y}`;
            }
          }
          if (pose.gardenGripReady()) {
            const palm = pos(`Middle1${side}`).lerp(pos(`Middle2${side}`), 0.5);
            maxGripError = Math.max(
              maxGripError,
              palm.distanceTo(
                new THREE.Vector3(
                  side === 'L' ? 0.12 : -0.12,
                  side === 'L' ? 0.326 : 0.4,
                  side === 'L' ? 0.5205 : 0.26
                )
              )
            );
          }
        }
        if (frame % 20 === 0) {
          scene.traverse((object) => {
            const mesh = object as THREE.SkinnedMesh;
            if (!mesh.isSkinnedMesh) return;
            mesh.skeleton.update();
            if (!/Worker_(?:Feet|Legs)/.test(mesh.parent?.name ?? '')) return;
            for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
              mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
              minSole = Math.min(minSole, vertex.y);
              if (vertex.y < 0.255) furthestLow = Math.max(furthestLow, vertex.z);
            }
          });
        }
        if (frame === 20) {
          const heldY = pos('Hips').y;
          pose.restore();
          mixer.update(0);
          pose.applyGarden(false, gesture, 0);
          expect(pos('Hips').y).toBe(heldY);
        }
        if (frame === 119) {
          expect(y).toBeGreaterThan(0.75);
          expect(pose.gardenGripReady()).toBe(false);
        }
      }
      console.info('garden flow metrics', {
        worstChain,
        body,
        height,
        maxStep,
        maxStretch,
        maxFootError,
        minSole,
        furthestLow,
        maxGripError,
      });
      expect(maxStep).toBeLessThan(0.045);
      expect(maxStretch).toBeLessThan(1.05);
      expect(maxFootError).toBeLessThan(0.00001);
      expect(minSole).toBeGreaterThan(-0.015);
      expect(furthestLow + COMMUNITY_ANCHORS.allotmentGardener.position[2]).toBeLessThan(10.395);
      expect(maxGripError).toBeLessThan(0.012);
      expect(pose.gardenGripReady()).toBe(true);
      pose.restore();
      mixer.update(0);
      pose.releaseGarden();
      expect(pose.applyGarden(false, gesture, 1 / 60)).toBe(false);
      pose.applyGarden(true, gesture, 0, true);
      expect(pos('Hips').y).toBeCloseTo(0.44, 4);
      pose.restore();
      mixer.update(0);
      pose.applyGarden(false, gesture, 0, true);
      expect(pose.gardenGripReady()).toBe(false);
      expect(pos('Hips').y).toBeGreaterThan(0.75);
      pose.restore();
    }
});

describe('actual-rig baker linen skinning and distant preservation', () => {
  for (const body of ['masculine', 'feminine'])
    for (const height of [0.95, 1.08]) {
      it(`${body}/${height} binds cloth to the actual palette through work and locomotion`, () => {
        const gltf = bodies.get(body)!;
        const scene = clone(gltf.scene),
          wrapper = new THREE.Group();
        wrapper.position.set(4, 0.4, -6);
        wrapper.rotation.y = 0.9;
        wrapper.scale.set(0.96, height, 1.06);
        wrapper.add(scene);
        const skeletons = shareWorkerSkin(scene);
        const inverses = skeletons[0].boneInverses.map((x) => x.elements.slice());
        const original = new Map<THREE.BufferGeometry, number[]>();
        const bodySources = new Set<THREE.SkinnedMesh>();
        const tailored: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
        scene.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (m.isSkinnedMesh) {
            bodySources.add(m);
            original.set(m.geometry, Array.from(m.geometry.attributes.position.array));
            m.castShadow = !(m.parent?.name ?? '').includes('Worker_Feet');
          }
        });
        // Production fits the two civilian shirt surfaces before the apron.
        // Keep borrowed geometry/materials untouched while testing that assembly.
        for (const mesh of bodySources) {
          if (mesh.parent?.name !== 'Worker_Body') continue;
          const material = mesh.material as THREE.MeshStandardMaterial;
          const kind =
            material.name === 'Worker_Vest'
              ? 'collar'
              : material.name === (body === 'masculine' ? 'LightBrown' : 'White')
                ? 'shirt'
                : null;
          if (!kind) continue;
          const geometry = createWorkerShirtTrim(mesh, kind)!;
          expect(geometry).not.toBeNull();
          mesh.geometry = geometry;
          mesh.material = material.clone();
          mesh.material.vertexColors = true;
          tailored.push({ geometry, material: mesh.material });
        }
        expect(tailored).toHaveLength(2);
        scene.updateWorldMatrix(true, true);
        const apron = createBakerApron(scene)!;
        expect(apron).not.toBeNull();
        scene.updateWorldMatrix(true, true);
        expect(apron.skeleton).toBe(skeletons[0]);
        expect(apron.material).toMatchObject({
          vertexColors: true,
          roughness: 0.94,
          metalness: 0,
          map: null,
          transparent: false,
        });
        const geometry = apron.geometry;
        expect(geometry.index).not.toBeNull();
        expect(geometry.index!.count / 3).toBeLessThan(2200);
        // The old sliding front maximum made 23 mm depth kinks between rows,
        // and its full-width flat hem projected into the swinging hands.
        const surface = geometry.attributes.position;
        const widths = Array.from(
          { length: 25 },
          (_, row) => (surface.getX(row * 21 + 20) - surface.getX(row * 21)) / 2
        );
        expect(Math.max(...widths)).toBeLessThan(0.22);
        const restY = (name: string) =>
          new THREE.Vector3().setFromMatrixPosition(
            apron.skeleton.boneInverses[
              apron.skeleton.bones.findIndex((bone) => bone.name === name)
            ]
              .clone()
              .invert()
          ).y;
        const thigh = (restY('UpperLegL') + restY('UpperLegR')) / 2;
        const knee = (restY('LowerLegL') + restY('LowerLegR')) / 2;
        const drop = (thigh - geometry.userData.apronFit.hem) / (thigh - knee);
        const top = surface.getY(0),
          waist = geometry.userData.apronFit.waist,
          hem = geometry.userData.apronFit.hem,
          hip = restY('Hips');
        const rowAt = (y: number) =>
          widths.reduce(
            (best, _, row) =>
              Math.abs(surface.getY(row * 21 + 10) - y) < Math.abs(surface.getY(best * 21 + 10) - y)
                ? row
                : best,
            0
          );
        const bibHeights = [
          top - 0.03,
          top - 0.06,
          top - 0.13,
          (top + waist) / 2,
          waist + 0.01,
          waist - 0.025,
          hip + 0.07,
        ];
        const skirtRows = [
          hip - 0.03,
          THREE.MathUtils.lerp(hip, hem, 0.4),
          THREE.MathUtils.lerp(hip, hem, 0.7),
          hem,
        ].map(rowAt);
        expect(drop, 'linen ends on the lower thigh').toBeGreaterThanOrEqual(0.65);
        expect(drop, 'linen clears the moving knee').toBeLessThanOrEqual(0.8);
        // The hanging skirt opens gently toward its hem instead of ballooning
        // past it at the hip. The old >10% hip flare was an authored style pin.
        let previousWidth = 0;
        for (let row = 0; row <= 24; row++) {
          if (surface.getY(row * 21 + 10) > geometry.userData.apronFit.waist) continue;
          expect(widths[row]).toBeLessThanOrEqual(widths[24] + 0.002);
          expect(widths[row]).toBeGreaterThanOrEqual(previousWidth - 0.002);
          previousWidth = widths[row];
        }
        // Bind samples to rendered triangles at exact anatomical heights.
        // Nearest rows drift when the hem length changes; posing the sampled
        // vertices before barycentric interpolation matches the drawn surface.
        const clothTriangles: Array<{ ids: number[]; triangle: THREE.Triangle }> = [];
        for (let i = 0; i < geometry.index!.count; i += 3) {
          const ids = [0, 1, 2].map((k) => geometry.index!.getX(i + k));
          if (ids.some((id) => id >= 525)) continue;
          clothTriangles.push({
            ids,
            triangle: new THREE.Triangle(
              ...(ids.map((id) => new THREE.Vector3().fromBufferAttribute(surface, id)) as [
                THREE.Vector3,
                THREE.Vector3,
                THREE.Vector3,
              ])
            ),
          });
        }
        const bindCloth = (y: number, column: number) => {
          const edgeX = (c: number) => {
            for (let row = 0; row < 24; row++) {
              const a = row * 21 + c,
                b = a + 21;
              if (y > surface.getY(a) + 1e-7 || y < surface.getY(b) - 1e-7) continue;
              return THREE.MathUtils.lerp(
                surface.getX(a),
                surface.getX(b),
                (surface.getY(a) - y) / (surface.getY(a) - surface.getY(b))
              );
            }
            throw new Error('No cloth edge at anatomical height');
          };
          const x = THREE.MathUtils.lerp(
            edgeX(Math.floor(column)),
            edgeX(Math.ceil(column)),
            column % 1
          );
          const ray = new THREE.Ray(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
          const hit = new THREE.Vector3();
          for (const face of clothTriangles) {
            if (
              !ray.intersectTriangle(face.triangle.a, face.triangle.b, face.triangle.c, false, hit)
            )
              continue;
            return {
              ids: face.ids,
              bary: face.triangle.getBarycoord(hit, new THREE.Vector3())!,
              upper: y > top - 0.08,
              label: `height${y}/column${column}`,
            };
          }
          throw new Error('No rendered cloth triangle at anatomical sample');
        };
        const bibSamples = bibHeights.flatMap((y) =>
          (y > top - 0.08 ? [1, 7, 10, 13, 19] : [7, 10, 13]).map((column) => bindCloth(y, column))
        );
        for (const y of [top - 0.13, waist + 0.02, waist - 0.02])
          for (const column of [10 + 1 / 3, 10 + 2 / 3]) bibSamples.push(bindCloth(y, column));
        // Raised sewing shares the cloth's XY field. A 1.5 mm normal offset
        // cannot change joint ownership or drift independently during a bend.
        let seamWeightDelta = 0;
        for (let row = 0; row <= 24; row++)
          for (const side of [0, 1]) {
            const base = row * 21 + (side ? 20 : 0),
              sewn = 525 + side * 50 + row * 2,
              jointWeights = new Map<number, number>();
            for (let k = 0; k < 4; k++) {
              const joint = geometry.attributes.skinIndex.getComponent(base, k);
              jointWeights.set(
                joint,
                (jointWeights.get(joint) ?? 0) +
                  geometry.attributes.skinWeight.getComponent(base, k)
              );
            }
            for (let k = 0; k < 4; k++) {
              const joint = geometry.attributes.skinIndex.getComponent(sewn, k);
              jointWeights.set(
                joint,
                (jointWeights.get(joint) ?? 0) -
                  geometry.attributes.skinWeight.getComponent(sewn, k)
              );
            }
            seamWeightDelta = Math.max(
              seamWeightDelta,
              ...[...jointWeights.values()].map(Math.abs)
            );
          }
        expect(seamWeightDelta).toBe(0);
        const centreDepths = widths.map((_, row) => surface.getZ(row * 21 + 10));
        for (let row = 1; row < 24; row++)
          expect(
            Math.abs(centreDepths[row + 1] - 2 * centreDepths[row] + centreDepths[row - 1])
          ).toBeLessThan(0.0075);
        for (const column of [0, 20])
          expect(centreDepths[24] - surface.getZ(24 * 21 + column)).toBeGreaterThan(0.02);
        expect(geometry.attributes.skinIndex.array).toBeInstanceOf(Uint8Array);
        let weightError = 0;
        for (let i = 0; i < geometry.attributes.skinWeight.count; i++) {
          let total = 0;
          for (let j = 0; j < 4; j++) total += geometry.attributes.skinWeight.getComponent(i, j);
          weightError = Math.max(weightError, Math.abs(total - 1));
        }
        expect(weightError).toBeLessThan(1e-7);
        for (const key of ['position', 'normal', 'color', 'skinIndex', 'skinWeight'])
          expect(Array.from(geometry.attributes[key].array).every(Number.isFinite)).toBe(true);
        const lod = createWorkerBodyLod(scene)!;
        expect(lod).not.toBeNull();
        expect(lod.meshes).toHaveLength(2);
        const cast = lod.sources.filter((m) => m.castShadow === apron.castShadow);
        const offset = cast
          .slice(0, cast.indexOf(apron))
          .reduce((n, m) => n + m.geometry.attributes.position.count, 0);
        const far = lod.meshes.find((m) => m.castShadow === apron.castShadow)!;
        const mixer = new THREE.AnimationMixer(scene),
          pose = createSeatedWorkerPose(
            scene,
            height,
            0.96,
            undefined,
            'none',
            false,
            SKIRT_OVER_LAP
          );
        const actual = new THREE.Vector3(),
          expected = new THREE.Vector3(),
          raw = new THREE.Vector3(),
          part = new THREE.Vector3();
        const triangleA = new THREE.Vector3(),
          triangleB = new THREE.Vector3(),
          triangleC = new THREE.Vector3();
        const first = new THREE.Vector3();
        const forward = new THREE.Vector3(0, 0, 1).transformDirection(scene.matrixWorld);
        const ray = new THREE.Raycaster(),
          rayOrigin = new THREE.Vector3();
        const trousers = scene.getObjectByName('Worker_Legs')!;
        const torsoSurfaces: THREE.SkinnedMesh[] = [];
        scene.traverse((object) => {
          const mesh = object as THREE.SkinnedMesh;
          if (
            mesh.isSkinnedMesh &&
            bodySources.has(mesh) &&
            /Worker_(Body|Legs)/.test(mesh.parent?.name ?? '')
          )
            torsoSurfaces.push(mesh);
        });
        let maxBibDistance = 0,
          maxBibIntrusion = 0,
          maxUpperBibIntrusion = 0,
          worstBib = '',
          worstIntrusion = '',
          worstIntrusionDonor = '';
        const bodyTriangles: number[][] = [];
        const trunkMeshes = torsoSurfaces;
        trunkMeshes.forEach((mesh, meshIndex) => {
          for (let i = 0; i < mesh.geometry.index!.count; i += 3)
            bodyTriangles.push([
              meshIndex,
              ...[0, 1, 2].map((k) => mesh.geometry.index!.getX(i + k)),
            ]);
        });
        let maxPokeThrough = 0,
          rayHits = 0,
          worstFit = '';
        let movement = 0,
          maxError = 0,
          maxFarError = 0;
        let sample = 0,
          seatedFrames = 0;
        const seatedOutwardRays = new Map<string, number>();
        for (const name of ['worker-idle', 'worker-walk', 'worker-run', 'worker-break', 'seated']) {
          mixer.stopAllAction();
          const clip = gltf.animations.find(
            (c) => c.name === (name === 'seated' ? 'worker-break' : name)
          )!;
          mixer.clipAction(clip).reset().play();
          for (const phase of [0, 0.23, 0.58, 0.87]) {
            pose.restore();
            mixer.setTime(clip.duration * phase);
            if (name === 'worker-break') pose.applyTask('bake');
            if (name === 'seated') {
              pose.apply();
              seatedFrames++;
            }
            scene.updateWorldMatrix(true, true);
            apron.skeleton.update();
            function checkFit(point: THREE.Vector3, location: string) {
              rayOrigin.copy(point).add(forward);
              ray.set(rayOrigin, part.copy(forward).negate());
              const hit = ray.intersectObject(trousers, true)[0];
              if (hit) {
                rayHits++;
                if (1 - hit.distance > maxPokeThrough) {
                  maxPokeThrough = 1 - hit.distance;
                  worstFit = `${name}/phase${phase}/${location}`;
                }
              }
            }
            {
              const posedTrunk = trunkMeshes.map((mesh) =>
                Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) =>
                  mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)
                )
              );
              const triangle = new THREE.Triangle(),
                closest = new THREE.Vector3();
              function checkBib(
                point: THREE.Vector3,
                location: string,
                upper = false,
                fitted = true
              ) {
                let nearest = Infinity,
                  signed = 0,
                  donor = '';
                for (const [m, a, b, c] of bodyTriangles) {
                  triangle.set(posedTrunk[m][a], posedTrunk[m][b], posedTrunk[m][c]);
                  triangle.closestPointToPoint(point, closest);
                  const distance = closest.distanceTo(point);
                  if (distance < nearest) {
                    nearest = distance;
                    signed = triangle.getNormal(part).dot(raw.copy(point).sub(closest));
                    donor = `${trunkMeshes[m].parent?.name}/${(trunkMeshes[m].material as THREE.Material).name}/${a},${b},${c}`;
                  }
                }
                if (
                  name === 'seated' &&
                  phase === 0.58 &&
                  ['seated-row14/column8', 'seated-row14/column12'].includes(location)
                ) {
                  const index = 14 * 21 + (location.endsWith('column8') ? 8 : 12);
                  const face = clothTriangles.find((face) => face.ids.includes(index))!;
                  const restSign = face.triangle.getNormal(new THREE.Vector3()).z < 0 ? -1 : 1;
                  const posed = new THREE.Triangle(
                    ...(face.ids.map((id) =>
                      apron
                        .getVertexPosition(id, new THREE.Vector3())
                        .applyMatrix4(apron.matrixWorld)
                    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3])
                  );
                  const normal = posed.getNormal(new THREE.Vector3()).multiplyScalar(restSign);
                  const probe = new THREE.Ray(point.clone().add(normal), normal.clone().negate());
                  let first = Infinity;
                  const hit = new THREE.Vector3();
                  for (const [m, a, b, c] of bodyTriangles) {
                    if (trunkMeshes[m].parent?.name !== 'Worker_Legs') continue;
                    if (
                      !probe.intersectTriangle(
                        posedTrunk[m][a],
                        posedTrunk[m][b],
                        posedTrunk[m][c],
                        false,
                        hit
                      )
                    )
                      continue;
                    const distance = probe.origin.distanceTo(hit);
                    if (distance < first) {
                      first = distance;
                    }
                  }
                  seatedOutwardRays.set(location, 1 - first);
                }
                if (upper) maxUpperBibIntrusion = Math.max(maxUpperBibIntrusion, -signed);
                if (fitted && nearest > maxBibDistance) {
                  maxBibDistance = nearest;
                  worstBib = `${name}/${phase}/${location}`;
                }
                if (-signed > maxBibIntrusion) {
                  maxBibIntrusion = -signed;
                  worstIntrusion = `${name}/${phase}/${location}`;
                  worstIntrusionDonor = donor;
                }
              }
              for (const binding of bibSamples) {
                actual.set(0, 0, 0);
                binding.ids.forEach((id, i) =>
                  actual.addScaledVector(
                    apron.getVertexPosition(id, triangleA).applyMatrix4(apron.matrixWorld),
                    binding.bary.getComponent(i)
                  )
                );
                checkBib(actual, binding.label, binding.upper);
              }
              // Keep the exact newly exposed 43 mm upper-skirt regression point
              // as additional coverage, alongside the height-stable bib samples.
              apron.getVertexPosition(14 * 21 + 10, actual).applyMatrix4(apron.matrixWorld);
              // On the longer feminine cut this row is BELOW Hips, a free
              // skirt point. Keep its penetration test; the original masculine
              // failure remains in the fitted zone with the same 40 mm limit.
              checkBib(actual, 'upper-skirt-regression', false, surface.getY(14 * 21 + 10) > hip);
              if (name === 'seated' && phase === 0.58)
                for (const column of [8, 12]) {
                  apron.getVertexPosition(14 * 21 + column, actual).applyMatrix4(apron.matrixWorld);
                  checkBib(actual, `seated-row14/column${column}`, false, false);
                }
              for (const row of skirtRows)
                for (const column of [1, 3, 5, 8, 10, 12, 15, 17, 19]) {
                  apron
                    .getVertexPosition(row * 21 + column, actual)
                    .applyMatrix4(apron.matrixWorld);
                  if (name === 'seated')
                    checkBib(actual, `seated-row${row}/column${column}`, false, false);
                  else checkFit(actual, `row${row}/column${column}`);
                }
              // Rasterised triangle interiors can intersect even when corners clear.
              for (const row of skirtRows.map((row) => Math.min(23, row)))
                for (const column of [1, 3, 5, 8, 10, 12, 15, 17, 18]) {
                  const a = row * 21 + column,
                    b = a + 21;
                  for (const ids of [
                    [a, b + 1, b],
                    [a, a + 1, b + 1],
                  ]) {
                    apron.getVertexPosition(ids[0], triangleA).applyMatrix4(apron.matrixWorld);
                    apron.getVertexPosition(ids[1], triangleB).applyMatrix4(apron.matrixWorld);
                    apron.getVertexPosition(ids[2], triangleC).applyMatrix4(apron.matrixWorld);
                    actual
                      .copy(triangleA)
                      .add(triangleB)
                      .add(triangleC)
                      .multiplyScalar(1 / 3);
                    if (name === 'seated')
                      checkBib(actual, `seated-triangle${ids.join('/')}`, false, false);
                    else checkFit(actual, `triangle${ids.join('/')}`);
                  }
                }
            }
            for (let i = 0; i < geometry.attributes.position.count; i += 23) {
              raw
                .fromBufferAttribute(geometry.attributes.position, i)
                .applyMatrix4(apron.bindMatrix);
              expected.set(0, 0, 0);
              for (let j = 0; j < 4; j++) {
                const index = geometry.attributes.skinIndex.getComponent(i, j),
                  weight = geometry.attributes.skinWeight.getComponent(i, j);
                if (!weight) continue;
                part
                  .copy(raw)
                  .applyMatrix4(apron.skeleton.boneInverses[index])
                  .applyMatrix4(apron.skeleton.bones[index].matrixWorld);
                expected.addScaledVector(part, weight);
              }
              expected.applyMatrix4(apron.bindMatrixInverse).applyMatrix4(apron.matrixWorld);
              apron.getVertexPosition(i, actual).applyMatrix4(apron.matrixWorld);
              expect(actual.toArray().every(Number.isFinite)).toBe(true);
              maxError = Math.max(maxError, actual.distanceTo(expected));
              far.getVertexPosition(offset + i, part).applyMatrix4(far.matrixWorld);
              maxFarError = Math.max(maxFarError, actual.distanceTo(part));
              if (i === 0) {
                if (!sample) first.copy(actual);
                else movement = Math.max(movement, actual.distanceTo(first));
              }
            }
            sample++;
          }
        }
        expect(seatedFrames).toBe(4);
        expect(seatedOutwardRays.size).toBe(2);
        expect([...seatedOutwardRays.values()].every(Number.isFinite)).toBe(true);
        expect(Math.max(...seatedOutwardRays.values()), 'reported seated cloth rays').toBeLessThan(
          0.008
        );
        expect(rayHits).toBeGreaterThan(100);
        expect(maxBibDistance, `bib stands away at ${worstBib}`).toBeLessThan(0.04);
        expect(maxUpperBibIntrusion).toBeLessThan(0.0005);
        expect(
          maxBibIntrusion,
          `cloth penetrates at ${worstIntrusion}: ${worstIntrusionDonor}`
        ).toBeLessThan(0.008);
        expect(geometry.userData.apronFit.maxDiscardedWeight).toBeLessThan(0.1);
        const torsoJoint = apron.skeleton.bones.findIndex((bone) => bone.name === 'Torso');
        expect(
          Array.from(geometry.attributes.skinIndex.array).some(
            (joint, i) => joint === torsoJoint && geometry.attributes.skinWeight.array[i] > 0
          )
        ).toBe(true);
        expect(maxPokeThrough, `trousers cover apron at ${worstFit}`).toBeLessThan(0.008);
        expect(maxError).toBeLessThan(1e-6);
        expect(maxFarError).toBeLessThan(1e-6);
        expect(movement).toBeGreaterThan(0.05);
        expect(apron.skeleton.boneInverses.map((x) => x.elements)).toEqual(inverses);
        for (const [g, p] of original) expectSameArray(Array.from(g.attributes.position.array), p);
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(4, 0.4, 110);
        lod.update(camera);
        expect(apron.visible).toBe(false);
        expect(lod.meshes.every((m) => m.visible)).toBe(true);
        camera.position.copy(wrapper.position);
        for (let i = 0; i < 12; i++) lod.update(camera);
        expect(apron.visible).toBe(true);
        pose.restore();
        lod.dispose();
        apron.geometry.dispose();
        apron.material.dispose();
        tailored.forEach(({ geometry, material }) => {
          geometry.dispose();
          material.dispose();
        });
        // Skins the real rigs through every clip: 9.4 s on the two-core CI
        // runner under coverage, at the edge of the 10 s default.
      }, 60_000);
    }
});

describe('route-supported seat choreography on the actual rigs', () => {
  for (const body of ['masculine', 'feminine'])
    it(`${body} keeps canonical contacts across mixer phases and restores a private probe exactly`, () => {
      const gltf = bodies.get(body)!;
      const clip = gltf.animations.find((c) => c.name === 'worker-break')!;
      const walk = gltf.animations.find((c) => c.name === 'worker-walk')!;
      const buffers: Uint8Array[] = [];
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh) return;
        for (const attribute of Object.values(mesh.geometry.attributes))
          buffers.push(
            new Uint8Array(
              attribute.array.buffer,
              attribute.array.byteOffset,
              attribute.array.byteLength
            )
          );
      });
      for (const track of [...clip.tracks, ...walk.tracks])
        for (const values of [track.times, track.values])
          buffers.push(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
      const beforeBuffers = buffers.map((buffer) => Buffer.from(buffer));
      const inverseBinds: number[][] = [];
      gltf.scene.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh)
          inverseBinds.push(
            ...(o as THREE.SkinnedMesh).skeleton.boneInverses.map((m) => m.toArray())
          );
      });
      const inverseBefore = JSON.stringify(inverseBinds);
      const contacts = new Map<number, number[]>();
      for (const phase of [0.07, 0.39, 0.83]) {
        const scene = clone(gltf.scene);
        const mixer = new THREE.AnimationMixer(scene);
        mixer.clipAction(walk).play().setEffectiveWeight(phase);
        mixer
          .clipAction(clip)
          .play()
          .setEffectiveWeight(1 - phase);
        mixer.setTime(walk.duration * phase);
        scene.updateMatrixWorld(true);
        const snapshot = () => {
          const values: number[] = [];
          scene.traverse((o) =>
            values.push(...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray())
          );
          return values;
        };
        const before = snapshot();
        let pose = createSeatedWorkerPose(scene, 1, 1, clip);
        expect(snapshot()).toEqual(before);
        // A rebuilt controller after a restored overlay sees the same source.
        pose.applySeat({ amount: 0.6, support: 1, x: 0, z: 0, yaw: 0 });
        pose.restore();
        expect(snapshot()).toEqual(before);
        pose = createSeatedWorkerPose(scene, 1, 1, clip);
        expect(snapshot()).toEqual(before);
        for (const amount of [0, 0.5, 1]) {
          mixer.setTime(walk.duration * (phase + amount * 0.11));
          pose.applySeat({ amount, support: 1, x: 0, z: 0, yaw: 0 });
          const values = ['FootL', 'FootR'].flatMap((name) => {
            const foot = scene.getObjectByName(name)!;
            return [
              ...foot.getWorldPosition(new THREE.Vector3()).toArray(),
              ...foot.getWorldQuaternion(new THREE.Quaternion()).toArray(),
            ];
          });
          const reference = contacts.get(amount);
          if (reference)
            values.forEach((v, i) => expect(Math.abs(v - reference[i])).toBeLessThan(1e-6));
          else contacts.set(amount, values);
          pose.restore();
        }
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
      }
      buffers.forEach((buffer, i) =>
        expect(Buffer.from(buffer).equals(beforeBuffers[i])).toBe(true)
      );
      const inverses: number[][] = [];
      gltf.scene.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh)
          inverses.push(...(o as THREE.SkinnedMesh).skeleton.boneInverses.map((m) => m.toArray()));
      });
      expect(JSON.stringify(inverses)).toBe(inverseBefore);
    });
  for (const body of ['masculine', 'feminine'])
    for (const height of [0.95, 1.08]) {
      it(`${body}/${height} lowers and rises on canonical soles, preserving upper-body seat anchors`, () => {
        const gltf = bodies.get(body)!,
          scene = clone(gltf.scene),
          actor = new THREE.Group(),
          wrapper = new THREE.Group();
        const width = height === 0.95 ? 0.96 : 1.06;
        wrapper.scale.set(width, height, width);
        wrapper.add(scene);
        actor.add(wrapper);
        const mixer = new THREE.AnimationMixer(scene),
          clip = gltf.animations.find((c) => c.name === 'worker-break')!;
        mixer.clipAction(clip).play();
        mixer.setTime(clip.duration * 0.23);
        actor.updateMatrixWorld(true);
        const pose = createSeatedWorkerPose(scene, height, width, clip);
        const pos = (name: string) =>
          scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
        const footGroup = scene.getObjectByName('Worker_Feet')!;
        const originals = new Map<
          THREE.Object3D,
          { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
        >();
        scene.traverse((o) =>
          originals.set(o, {
            position: o.position.clone(),
            quaternion: o.quaternion.clone(),
            scale: o.scale.clone(),
          })
        );
        pose.apply();
        const legacy = new Map<
          THREE.Object3D,
          { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
        >();
        scene.traverse((o) =>
          legacy.set(o, {
            position: o.position.clone(),
            quaternion: o.quaternion.clone(),
            scale: o.scale.clone(),
          })
        );
        pose.restore();
        pose.applySeat({ amount: 1, support: 1, x: 0, z: 0, yaw: 0 });
        for (const [o, b] of legacy) {
          // The new cue holds a canonical boot stance; legacy upper-body/seat
          // anchors stay exact, while legs are solved to fixed contacts.
          if (/^(UpperLeg|LowerLeg|Foot)/.test(o.name)) continue;
          expect(o.position.distanceTo(b.position)).toBeLessThan(1e-6);
          // GLB quaternions carry float32 norm error; compare actual components.
          expect(
            o.quaternion
              .toArray()
              .map((v, i) => Math.abs(v - b.quaternion.toArray()[i]))
              .every((v) => v < 1e-7),
            o.name
          ).toBe(true);
          expect(o.scale.distanceTo(b.scale)).toBeLessThan(1e-6);
        }
        pose.restore();
        let maxStep = 0,
          maxFootDrift = 0,
          maxStretch = 0,
          minSole = Infinity;
        for (const floor of [0, 0.048])
          for (const rising of [false, true]) {
            let previous: THREE.Vector3 | undefined, planted: THREE.Vector3[] | undefined;
            for (let frame = 0; frame <= 54; frame++) {
              const t = frame / 54,
                smooth = t * t * (3 - 2 * t),
                amount = rising ? 1 - smooth : smooth;
              pose.restore();
              mixer.setTime(clip.duration * 0.23);
              actor.updateMatrixWorld(true);
              pose.applySeat({ amount, support: 1, x: 0, z: 0, yaw: 0 }, floor);
              const pelvis = pos('Hips');
              if (previous) maxStep = Math.max(maxStep, pelvis.distanceTo(previous));
              previous = pelvis;
              const feet = [pos('FootL'), pos('FootR')];
              if (planted)
                for (let i = 0; i < 2; i++)
                  maxFootDrift = Math.max(maxFootDrift, feet[i].distanceTo(planted[i]));
              else planted = feet;
              for (const side of ['L', 'R'])
                maxStretch = Math.max(
                  maxStretch,
                  scene.getObjectByName('LowerLeg' + side)!.scale.y /
                    originals.get(scene.getObjectByName('LowerLeg' + side)!)!.scale.y
                );
              scene.traverse((o) => {
                if ((o as THREE.SkinnedMesh).isSkinnedMesh)
                  (o as THREE.SkinnedMesh).skeleton.update();
              });
              minSole = Math.min(
                minSole,
                new THREE.Box3().setFromObject(footGroup, true).min.y - floor
              );
              expect(
                [...pelvis.toArray(), ...feet.flatMap((f) => f.toArray())].every(Number.isFinite)
              ).toBe(true);
            }
          }
        expect(maxStep).toBeLessThan(0.025);
        expect(maxFootDrift).toBeLessThan(1e-5);
        expect(maxStretch).toBeLessThan(1.18);
        expect(minSole).toBeGreaterThan(-0.012);
        pose.restore();
        // Full support cancels the actual actor's moving position and eased yaw.
        let reference: THREE.Vector3[] | undefined, rotations: THREE.Quaternion[] | undefined;
        for (let frame = 0; frame <= 25; frame++) {
          const yaw = -1.4 + frame * 0.11;
          actor.position.set(frame * 0.006, 0, -frame * 0.004);
          actor.rotation.y = yaw;
          pose.restore();
          mixer.setTime(clip.duration * 0.23);
          actor.updateMatrixWorld(true);
          const dx = -actor.position.x,
            dz = -actor.position.z;
          pose.applySeat({
            amount: 0.5,
            support: 1,
            x: dx * Math.cos(yaw) - dz * Math.sin(yaw),
            z: dx * Math.sin(yaw) + dz * Math.cos(yaw),
            yaw: -yaw,
          });
          const points = [pos('Hips'), pos('FootL'), pos('FootR')],
            quats = ['FootL', 'FootR'].map((n) =>
              scene.getObjectByName(n)!.getWorldQuaternion(new THREE.Quaternion())
            );
          if (reference) {
            for (let i = 0; i < 3; i++)
              expect(points[i].distanceTo(reference[i])).toBeLessThan(1e-5);
            for (let i = 0; i < 2; i++) expect(quats[i].angleTo(rotations![i])).toBeLessThan(0.002);
          } else {
            reference = points;
            rotations = quats;
          }
        }
        pose.restore();
        actor.position.set(0, 0, 0);
        actor.rotation.y = 0;
        actor.updateMatrixWorld(true);
        // Placement/release steps clear both soles while either endpoint moves.
        for (const phase of Array.from({ length: 8 }, (_, i) => i / 8))
          for (const support of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
            mixer.stopAllAction();
            const walk = gltf.animations.find((c) => c.name === 'worker-walk')!;
            mixer.clipAction(walk).play();
            mixer.setTime(walk.duration * phase);
            actor.updateMatrixWorld(true);
            pose.applySeat({ amount: 0, support, x: 0, z: 0, yaw: 0 });
            scene.traverse((o) => {
              if ((o as THREE.SkinnedMesh).isSkinnedMesh)
                (o as THREE.SkinnedMesh).skeleton.update();
            });
            expect(new THREE.Box3().setFromObject(footGroup, true).min.y).toBeGreaterThan(0.001);
            for (const side of ['L', 'R'])
              expect(
                scene.getObjectByName('LowerLeg' + side)!.scale.y /
                  originals.get(scene.getObjectByName('LowerLeg' + side)!)!.scale.y
              ).toBeLessThan(1.18);
            pose.restore();
          }
        pose.restore();
      });
    }
});

describe('duty handover continuity', () => {
  for (const body of ['masculine', 'feminine'])
    it(`${body} releases a tray posture without a semantic wrist jump`, () => {
      const asset = bodies.get(body)!;
      for (const height of [0.95, 1.08]) {
        const scene = clone(asset.scene),
          actor = new THREE.Group();
        const width = height === 0.95 ? 0.96 : 1.06;
        actor.scale.set(width, height, width);
        actor.position.set(3, 0, -4);
        actor.rotation.y = 0.7;
        actor.add(scene);
        const mixer = new THREE.AnimationMixer(scene);
        const pose = createSeatedWorkerPose(scene, height, width);
        const gesture = sampleWorkerGesture('bake', 2.2, createWorkerGesture());
        const objects: THREE.Object3D[] = [];
        scene.traverse((o) => objects.push(o));
        const snapshot = () =>
          objects.flatMap((o) => [
            ...o.position.toArray(),
            ...o.quaternion.toArray(),
            ...o.scale.toArray(),
          ]);
        const pos = (name: string) =>
          scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
        const clip = asset.animations.find((c) => c.name === 'worker-break')!;
        mixer.clipAction(clip).play();
        mixer.setTime(0.3);
        actor.updateMatrixWorld(true);
        const source = snapshot();
        pose.applyTask('bake', gesture);
        const endpoint = snapshot();
        pose.restore();
        pose.applyDuty('bake', gesture, 1);
        expect(snapshot()).toEqual(endpoint);
        pose.restore();
        expect(snapshot()).toEqual(source);
        pose.applyIdle(gesture);
        const base = snapshot();
        pose.restore();
        pose.applyDuty('bake', gesture, 0);
        expect(snapshot()).toEqual(base);
        pose.restore();
        let previous: THREE.Vector3 | undefined, previousKnees: THREE.Vector3[] | undefined;
        let maxStep = 0,
          maxStretch = 0,
          maxKneeStep = 0;
        const footGroup = scene.getObjectByName('Worker_Feet')!;
        scene.traverse((o) => {
          if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.update();
        });
        const sourceSole = new THREE.Box3().setFromObject(footGroup, true).min.y;
        const calfScales = ['L', 'R'].map(
          (side) => scene.getObjectByName('LowerLeg' + side)!.scale.y
        );
        for (const target of [1, 0, 1, 0]) {
          let weight = target === 1 ? 0 : 1;
          for (let frame = 0; frame < 48; frame++) {
            weight = THREE.MathUtils.damp(weight, target, 4.5, 1 / 60);
            const amount = THREE.MathUtils.smoothstep(weight, 0.002, 0.98);
            const feet = [pos('FootL'), pos('FootR')];
            pose.applyDuty('bake', gesture, amount);
            const wrist = pos('WristL');
            if (previous) maxStep = Math.max(maxStep, wrist.distanceTo(previous));
            previous = wrist;
            const knees = ['LowerLegL', 'LowerLegR'].map(pos);
            if (previousKnees)
              knees.forEach((p, i) => {
                maxKneeStep = Math.max(maxKneeStep, p.distanceTo(previousKnees![i]));
              });
            previousKnees = knees;
            if (frame % 6 === 0) {
              scene.traverse((o) => {
                if ((o as THREE.SkinnedMesh).isSkinnedMesh)
                  (o as THREE.SkinnedMesh).skeleton.update();
              });
              expect(new THREE.Box3().setFromObject(footGroup, true).min.y).toBeGreaterThan(
                sourceSole - 0.008
              );
            }
            for (let i = 0; i < 2; i++) {
              expect(pos('Foot' + ['L', 'R'][i]).distanceTo(feet[i])).toBeLessThan(1e-6);
              maxStretch = Math.max(
                maxStretch,
                scene.getObjectByName('LowerLeg' + ['L', 'R'][i])!.scale.y / calfScales[i]
              );
            }
            expect(snapshot().every(Number.isFinite)).toBe(true);
            pose.restore();
            expect(snapshot()).toEqual(source);
          }
          previous = undefined;
          previousKnees = undefined;
        }
        expect(maxStep).toBeLessThan(0.04);
        expect(maxStretch).toBeLessThan(1.18);
        expect(maxKneeStep).toBeLessThan(0.04);
        // Incoming gait contacts belong to this sample, never a frozen duty episode.
        mixer.stopAllAction();
        const walk = asset.animations.find((c) => c.name === 'worker-walk')!;
        mixer.clipAction(walk).play();
        for (const phase of [0.1, 0.35, 0.7])
          for (const amount of [0.15, 0.5, 0.85]) {
            mixer.setTime(walk.duration * phase);
            actor.updateMatrixWorld(true);
            const feet = ['FootL', 'FootR'].map((n) => pos(n));
            const source = snapshot();
            pose.applyDuty('bake', gesture, amount, true);
            feet.forEach((p, i) =>
              expect(pos(['FootL', 'FootR'][i]).distanceTo(p)).toBeLessThan(1e-6)
            );
            pose.restore();
            expect(snapshot()).toEqual(source);
          }
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
      }
    });
  for (const body of ['masculine', 'feminine'])
    it(`${body} blends ordinary duties over the same source without changing gait or restore`, () => {
      const asset = bodies.get(body)!,
        scene = clone(asset.scene);
      const mixer = new THREE.AnimationMixer(scene);
      const pose = createSeatedWorkerPose(scene);
      const objects: THREE.Object3D[] = [];
      scene.traverse((o) => objects.push(o));
      const snapshot = () =>
        objects.flatMap((o) => [
          ...o.position.toArray(),
          ...o.quaternion.toArray(),
          ...o.scale.toArray(),
        ]);
      for (const action of [
        'inspect',
        'operate',
        'sample',
        'repair',
        'supervise',
        'radio',
      ] as const) {
        mixer.stopAllAction();
        mixer
          .clipAction(
            asset.animations.find(
              (c) => c.name === 'worker-' + (action === 'operate' ? 'inspect' : action)
            )!
          )
          .play();
        mixer.setTime(0.38);
        scene.updateMatrixWorld(true);
        const source = snapshot();
        const gesture = sampleWorkerGesture(action, 2.1, createWorkerGesture());
        pose.applyWork(action, gesture);
        const full = snapshot();
        pose.restore();
        pose.applyDuty(action, gesture, 1);
        expect(snapshot()).toEqual(full);
        pose.restore();
        const feet = ['FootL', 'FootR'].map((n) =>
          scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())
        );
        for (const amount of [0, 0.15, 0.5, 0.85, 1]) {
          pose.applyDuty(action, gesture, amount, true);
          feet.forEach((p, i) =>
            expect(
              scene
                .getObjectByName(['FootL', 'FootR'][i])!
                .getWorldPosition(new THREE.Vector3())
                .distanceTo(p)
            ).toBeLessThan(1e-7)
          );
          pose.restore();
          expect(snapshot()).toEqual(source);
        }
      }
      mixer.stopAllAction();
    });
});

describe('balanced stationary duty support on the real rigs', () => {
  for (const body of ['masculine', 'feminine'])
    it(`${body} plants ordinary duties without changing incoming gait or pose restore`, () => {
      const asset = bodies.get(body)!;
      for (const [height, width] of [
        [0.95, 0.94],
        [1.08, 1.07],
      ]) {
        const scene = clone(asset.scene),
          parent = new THREE.Group();
        parent.position.set(9, 0.4, -11);
        parent.rotation.y = 1.2;
        parent.scale.set(width, height, width);
        parent.add(scene);
        parent.updateMatrixWorld(true);
        const pose = createSeatedWorkerPose(
          scene,
          height,
          width,
          asset.animations.find((c) => c.name === 'worker-break')
        );
        const mixer = new THREE.AnimationMixer(scene);
        const objects: THREE.Object3D[] = [];
        const feet: THREE.SkinnedMesh[] = [];
        scene.traverse((o) => {
          objects.push(o);
          if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.parent?.name.includes('Worker_Feet'))
            feet.push(o as THREE.SkinnedMesh);
        });
        const snapshot = () =>
          objects.flatMap((o) => [
            ...o.position.toArray(),
            ...o.quaternion.toArray(),
            ...o.scale.toArray(),
          ]);
        const localFoot = (side: string) =>
          parent.worldToLocal(
            scene.getObjectByName('Foot' + side)!.getWorldPosition(new THREE.Vector3())
          );
        for (const action of [
          'inspect',
          'operate',
          'repair',
          'sample',
          'radio',
          'supervise',
        ] as const) {
          mixer.stopAllAction();
          const clip = asset.animations.find(
            (c) => c.name === 'worker-' + (action === 'operate' ? 'inspect' : action)
          )!;
          mixer.clipAction(clip).play();
          for (const phase of [0, 0.19, 0.53, 0.8]) {
            mixer.setTime(clip.duration * phase);
            parent.updateMatrixWorld(true);
            const incoming = snapshot(),
              gesture = sampleWorkerGesture(action, phase * 7, createWorkerGesture());
            pose.applyDuty(action, gesture, 1);
            const ankles = ['L', 'R'].map(localFoot);
            expect(
              Math.abs(ankles[0].z - ankles[1].z),
              `${action}/${phase} fore-aft stance`
            ).toBeLessThan(0.06);
            expect(Math.abs(ankles[0].x - ankles[1].x)).toBeGreaterThan(0.14);
            for (const side of ['L', 'R']) {
              const foot = scene.getObjectByName('Foot' + side)!;
              let sole = Infinity,
                hits = 0;
              for (const mesh of feet) {
                mesh.skeleton.update();
                const joint = mesh.skeleton.bones.indexOf(foot as THREE.Bone);
                const indices = mesh.geometry.attributes.skinIndex,
                  weights = mesh.geometry.attributes.skinWeight;
                for (let i = 0; i < indices.count; i++) {
                  let belongs = false;
                  for (let j = 0; j < 4; j++)
                    if (indices.getComponent(i, j) === joint && weights.getComponent(i, j) > 0.5)
                      belongs = true;
                  if (!belongs) continue;
                  const p = mesh
                    .getVertexPosition(i, new THREE.Vector3())
                    .applyMatrix4(mesh.matrixWorld);
                  sole = Math.min(sole, p.y - parent.position.y);
                  hits++;
                }
              }
              expect(hits).toBeGreaterThan(8);
              expect(sole, `${action}/${phase}/${side} actual skin sole`).toBeGreaterThan(-0.003);
              expect(sole, `${action}/${phase}/${side} actual skin sole`).toBeLessThan(0.003);
            }
            pose.restore();
            expect(snapshot()).toEqual(incoming);
            const incomingFeet = ['L', 'R'].map(localFoot);
            for (const amount of [0, 0.2, 0.6, 1]) {
              pose.applyDuty(action, gesture, amount, true);
              ['L', 'R'].forEach((side, i) =>
                expect(localFoot(side).distanceTo(incomingFeet[i])).toBeLessThan(1e-7)
              );
              pose.restore();
              expect(snapshot()).toEqual(incoming);
            }
          }
        }
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
      }
    });
});

describe('fitted pupil contact and quiet directional attention', () => {
  for (const body of ['masculine', 'feminine'] as const) {
    it(`${body} keeps pupils within actual animated eye fronts through gaze and affine blinks`, () => {
      const scene = clone(bodies.get(body)!.scene),
        parent = new THREE.Group();
      parent.position.set(9, 0.4, -11);
      parent.rotation.y = 1.2;
      parent.scale.set(0.96, 1.08, 0.96);
      parent.add(scene);
      parent.updateMatrixWorld(true);
      const head = scene.getObjectByName('Head')!;
      let eye: THREE.SkinnedMesh | undefined;
      scene.traverse((o) => {
        if (
          (o as THREE.SkinnedMesh).isSkinnedMesh &&
          o.parent?.name.includes('Worker_Head') &&
          !Array.isArray((o as THREE.Mesh).material) &&
          ((o as THREE.Mesh).material as THREE.Material).name ===
            (body === 'masculine' ? 'Eye' : 'Brown')
        )
          eye = o as THREE.SkinnedMesh;
      });
      expect(eye).toBeDefined();
      const source = eye!.geometry,
        borrowed = Array.from(source.attributes.position.array);
      const headPoint = (index: number) =>
        eye!
          .getVertexPosition(index, new THREE.Vector3())
          .applyMatrix4(eye!.matrixWorld)
          .applyMatrix4(head.matrixWorld.clone().invert());
      const frontIndices = [new Set<number>(), new Set<number>()];
      for (let i = 0; i < source.index!.count; i += 3) {
        const ids = [source.index!.getX(i), source.index!.getX(i + 1), source.index!.getX(i + 2)];
        const [a, b, c] = ids.map(headPoint),
          n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        if (n.z > 0.8) for (const j of ids) frontIndices[headPoint(j).x < 0 ? 0 : 1].add(j);
      }
      expect(frontIndices.map((s) => s.size)).toEqual([4, 4]);
      const corners = frontIndices.map((set) => {
        const ids = [...set],
          origin = headPoint(ids[0]);
        const right = ids.slice(1).find((j) => {
          const p = headPoint(j).sub(origin);
          return Math.abs(p.x) > Math.abs(p.y) * 2;
        })!;
        const up = ids.slice(1).find((j) => {
          const p = headPoint(j).sub(origin);
          return Math.abs(p.y) > Math.abs(p.x) * 2;
        })!;
        return [ids[0], right, up];
      });
      const blink = createWorkerEyeBlink(scene, body);
      expect(blink.surfaces).toHaveLength(2);
      const material = new THREE.MeshStandardMaterial();
      const pair = createWorkerAccessoryPair('eye-pupils', material, blink.surfaces, body);
      const neighbour = createWorkerAccessoryPair('eye-pupils', material, blink.surfaces, body);
      const original = Array.from(pair.instanceMatrix.array),
        other = Array.from(neighbour.instanceMatrix.array);
      setWorkerPupilPose(pair, 0, 0, 0, 0.7);
      for (let i = 0; i < original.length; i++) {
        const col = (i % 16) >> 2;
        expect(pair.instanceMatrix.array[i]).toBe(Math.fround(original[i] * (col < 2 ? 0.7 : 1)));
      }
      setWorkerPupilPose(pair, 0);
      expect(Array.from(pair.instanceMatrix.array)).toEqual(original);
      const mount = new THREE.Group();
      mount.position.fromArray(WORKER_EYE_CENTRES[body]);
      head.add(mount);
      mount.add(pair);
      const mixer = new THREE.AnimationMixer(scene),
        matrix = new THREE.Matrix4(),
        point = new THREE.Vector3();
      const closureBounds: Record<string, { minV: number; maxV: number }> = {};
      let minimumU = 1,
        maximumU = 0,
        minimumV = 1,
        maximumV = 0,
        minBack = 0,
        maxFront = 0,
        contained = true,
        maxAffineError = 0;
      for (const clipName of ['worker-idle', 'worker-walk', 'worker-sample']) {
        const clip = bodies.get(body)!.animations.find((c) => c.name === clipName)!;
        expect(clip).toBeDefined();
        mixer.stopAllAction();
        mixer.clipAction(clip).play();
        for (const phase of [0.2, 0.7]) {
          mixer.setTime(phase);
          parent.updateMatrixWorld(true);
          for (const closure of [0, 0.35, 0.499, 0.75, 1]) {
            blink.apply(closure);
            for (const [x, y] of [
              [0, 0],
              [-1, -1],
              [-1, 1],
              [1, -1],
              [1, 1],
            ]) {
              setWorkerPupilPose(pair, 0, x, y);
              const openMatrix = Array.from(pair.instanceMatrix.array);
              setWorkerPupilPose(pair, closure, x, y);
              pair.instanceMatrix.array.forEach((value, i) => {
                const row = i % 16,
                  scale = [1, 5, 9, 13].includes(row) ? 1 - closure * 0.92 : 1;
                maxAffineError = Math.max(maxAffineError, Math.abs(value - openMatrix[i] * scale));
              });
              parent.updateMatrixWorld(true);
              expect(pair.visible).toBe(closure < 0.5);
              for (let instance = 0; instance < 2; instance++) {
                const [a, b, c] = corners[instance].map(headPoint),
                  h = b.sub(a),
                  v = c.sub(a);
                const n = h.clone().cross(v).normalize();
                if (n.z < 0) n.negate();
                const hh = h.dot(h),
                  vv = v.dot(v),
                  hv = h.dot(v),
                  det = hh * vv - hv * hv;
                pair.getMatrixAt(instance, matrix);
                const intoHead = head.matrixWorld
                  .clone()
                  .invert()
                  .multiply(pair.matrixWorld)
                  .multiply(matrix);
                let back = Infinity,
                  front = -Infinity;
                for (let j = 0; j < pair.geometry.attributes.position.count; j++) {
                  point
                    .fromBufferAttribute(pair.geometry.attributes.position, j)
                    .applyMatrix4(matrix);
                  contained &&=
                    pair.boundingBox!.containsPoint(point) &&
                    pair.boundingSphere!.containsPoint(point);
                  point
                    .fromBufferAttribute(pair.geometry.attributes.position, j)
                    .applyMatrix4(intoHead)
                    .sub(a);
                  const ph = point.dot(h),
                    pv = point.dot(v),
                    u = (ph * vv - pv * hv) / det,
                    w = (pv * hh - ph * hv) / det;
                  if (closure < 0.5) {
                    minimumU = Math.min(minimumU, u);
                    maximumU = Math.max(maximumU, u);
                    const cb = (closureBounds[closure] ??= { minV: 1, maxV: 0 });
                    cb.minV = Math.min(cb.minV, w);
                    cb.maxV = Math.max(cb.maxV, w);
                    minimumV = Math.min(minimumV, w);
                    maximumV = Math.max(maximumV, w);
                  }
                  back = Math.min(back, point.dot(n));
                  front = Math.max(front, point.dot(n));
                }
                expect(back).toBeLessThan(0);
                expect(front).toBeGreaterThan(0);
                minBack = Math.min(minBack, back);
                maxFront = Math.max(maxFront, front);
              }
            }
          }
        }
      }
      expect(maxAffineError).toBeLessThan(1e-8);
      expect(minimumU).toBeGreaterThan(-0.0001);
      expect(maximumU).toBeLessThan(1.0001);
      expect(minimumV, JSON.stringify(closureBounds)).toBeGreaterThan(-0.0001);
      expect(maximumV).toBeLessThan(1.0001);
      expect(minBack).toBeGreaterThan(-0.002);
      expect(maxFront).toBeLessThan(0.0041);
      expect(contained).toBe(true);
      setWorkerPupilPose(pair, 0, 1, -1);
      const looking = Array.from(pair.instanceMatrix.array);
      setWorkerPupilBlink(pair, 0.35);
      setWorkerPupilBlink(pair, 0);
      expectSameArray(Array.from(pair.instanceMatrix.array), looking);
      setWorkerPupilPose(pair, 0, 0, 0);
      expectSameArray(Array.from(pair.instanceMatrix.array), original);
      expectSameArray(Array.from(neighbour.instanceMatrix.array), other);
      const version = pair.instanceMatrix.version;
      setWorkerPupilPose(pair, NaN, NaN, Infinity);
      expect(pair.instanceMatrix.version).toBe(version);
      expectSameArray(Array.from(source.attributes.position.array), borrowed);
      blink.dispose();
      expect(eye!.geometry).toBe(source);
      pair.dispose();
      neighbour.dispose();
      material.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    });
  }

  it('leads the eased head, retains downward work attention and settles without an independent clock', () => {
    const target = createWorkerGesture(),
      head = createWorkerGesture(),
      out = createWorkerGaze();
    target.lookYaw = 0.22;
    target.lookPitch = 0.16;
    sampleWorkerGaze(target, head, 1 / 60, out);
    expect(out.horizontal).toBeGreaterThan(0);
    expect(out.vertical).toBeLessThan(0);
    const held = { ...out };
    sampleWorkerGaze(target, head, 0, out);
    expect(out).toEqual(held);
    head.lookYaw = target.lookYaw;
    head.lookPitch = target.lookPitch;
    for (let i = 0; i < 120; i++) sampleWorkerGaze(target, head, 1 / 60, out);
    expect(out.horizontal).toBeCloseTo(0.3, 6);
    expect(out.vertical).toBeCloseTo(-0.65, 6);
    target.lookYaw = head.lookYaw = 0;
    target.lookPitch = head.lookPitch = 0;
    for (let i = 0; i < 120; i++) sampleWorkerGaze(target, head, 1 / 60, out);
    expect(out).toEqual(createWorkerGaze());
    const samples = [15, 30, 60, 120].map((fps) => {
      const gaze = createWorkerGaze();
      target.lookYaw = 0.22;
      for (let i = 0; i < fps; i++) sampleWorkerGaze(target, head, 1 / fps, gaze);
      return gaze;
    });
    samples.forEach((g) => expect(g.horizontal).toBeCloseTo(samples[0].horizontal, 8));
    target.lookYaw = NaN;
    target.lookPitch = Infinity;
    sampleWorkerGaze(target, head, NaN, out);
    expect(Object.values(out).every(Number.isFinite)).toBe(true);
  });
});

it.each(['feminine', 'masculine'] as const)(
  '%s keeps the brow strokes seated on the actual brow ridge with and without PPE',
  (body) => {
    for (const helmet of [false, true]) {
      const scene = clone(bodies.get(body)!.scene);
      scene.updateMatrixWorld(true);
      const head = scene.getObjectByName('Head')!;
      const children = scene.getObjectByName('Worker_Head')!.children as THREE.SkinnedMesh[];
      const skin = children.find((m) => (m.material as THREE.Material).name === 'Skin')!;
      const brow = children.find((m) =>
        /^(DarkBrown|Eyebrows)$/.test((m.material as THREE.Material).name)
      )!;
      const source = brow.geometry;
      brow.geometry = retainWorkerBrows(brow, head, helmet)!;
      const prepared = brow.geometry;
      const count = prepared.index!.count;
      const islands = prepared.userData.workerBrowIslands as number[][];
      const ids = new Set(islands.flat());
      const outside = Array.from(prepared.index!.array).filter((i) => !ids.has(i));
      taperBrows(brow, head, body, skin);
      expect(prepared.index!.count).toBe(count);
      expectSameArray(
        Array.from(prepared.index!.array).filter((i) => !ids.has(i)),
        outside
      );
      const face = createWorkerFaceExpression(scene, body, '#ad7163');
      const toHead = head.matrixWorld.clone().invert();
      const point = (m: THREE.SkinnedMesh, i: number) =>
        m
          .getVertexPosition(m.geometry.index!.getX(i), new THREE.Vector3())
          .applyMatrix4(m.matrixWorld)
          .applyMatrix4(toHead);
      const triangles: THREE.Triangle[] = [];
      for (let i = 0; i < skin.geometry.index!.count; i += 3)
        triangles.push(new THREE.Triangle(point(skin, i), point(skin, i + 1), point(skin, i + 2)));
      const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1)),
        hit = new THREE.Vector3();
      for (const amount of [0, 0.5, 1]) {
        face.apply(amount);
        let low = Infinity,
          high = -Infinity;
        for (let i = 0; i < count; i += 3) {
          if (!ids.has(brow.geometry.index!.getX(i))) continue;
          const tri = new THREE.Triangle(point(brow, i), point(brow, i + 1), point(brow, i + 2));
          expect(tri.getNormal(hit).z).toBeGreaterThan(0.5);
          for (const p of [tri.a, tri.b, tri.c, tri.getMidpoint(new THREE.Vector3())]) {
            ray.origin.set(p.x, p.y, 0.3);
            let front = -Infinity;
            for (const t of triangles)
              if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) front = Math.max(front, hit.z);
            low = Math.min(low, p.z - front);
            high = Math.max(high, p.z - front);
          }
        }
        expect(low).toBeGreaterThan(0.00015);
        expect(high).toBeLessThan(0.003);
      }
      face.dispose();
      expect(brow.geometry).toBe(prepared);
      expectSameArray(prepared.attributes.skinIndex.array, source.attributes.skinIndex.array);
      expectSameArray(prepared.attributes.skinWeight.array, source.attributes.skinWeight.array);
      prepared.dispose();
    }
  }
);

describe('authored closed mouth and greeting brow contact', () => {
  for (const body of ['masculine', 'feminine'] as const) {
    for (const preserveScalp of [false, true]) {
      it(`${body} fits the full expression sweep and preserves ${preserveScalp ? 'helmet scalp' : 'civilian brows'} across real clips`, () => {
        const scene = clone(bodies.get(body)!.scene),
          parent = new THREE.Group();
        parent.position.set(-7, 0.3, 13);
        parent.rotation.y = 1.1;
        parent.scale.set(
          preserveScalp ? 1.06 : 0.96,
          preserveScalp ? 0.95 : 1.08,
          preserveScalp ? 1.06 : 0.96
        );
        parent.add(scene);
        parent.updateMatrixWorld(true);
        const head = scene.getObjectByName('Head')!;
        let skin: THREE.SkinnedMesh | undefined, brow: THREE.SkinnedMesh | undefined;
        scene.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (
            !m.isSkinnedMesh ||
            !m.parent?.name.includes('Worker_Head') ||
            Array.isArray(m.material)
          )
            return;
          if (m.material.name === 'Skin') skin = m;
          if (m.material.name === (body === 'masculine' ? 'Eyebrows' : 'DarkBrown')) brow = m;
        });
        expect(skin).toBeDefined();
        expect(brow).toBeDefined();
        const cached = brow!.geometry,
          cachedPositions = Array.from(cached.attributes.position.array);
        const fitted = retainWorkerBrows(brow!, head, preserveScalp)!;
        expect(fitted).not.toBeNull();
        brow!.geometry = fitted;
        const sourceStorage = Array.from(fitted.attributes.position.array);
        const source = Array.from({ length: fitted.attributes.position.count * 3 }, (_, i) =>
          fitted.attributes.position.getComponent(Math.floor(i / 3), i % 3)
        );
        const sourceIndices = Array.from(fitted.index!.array);
        const islands = fitted.userData.workerBrowIslands as number[][];
        expect(islands).toHaveLength(2);
        if (preserveScalp)
          expectSameArray(Array.from(fitted.index!.array), Array.from(cached.index!.array));
        const selected = new Set(islands.flat());
        const skinSource = skin!.geometry,
          skinPositions = Array.from(skinSource.attributes.position.array);
        const helper = createWorkerFaceExpression(scene, body, '#b08b6f');
        expect(helper.mouth).not.toBeNull();
        const neighbour = createWorkerFaceExpression(
          clone(bodies.get(body)!.scene),
          body,
          '#e0bba4'
        );
        const neighbourPositions = Array.from(neighbour.mouth!.geometry.attributes.position.array);
        expect(neighbour.mouth!.geometry).not.toBe(helper.mouth!.geometry);
        expect(neighbour.mouth!.material).not.toBe(helper.mouth!.material);
        expect(brow!.geometry).not.toBe(fitted);
        expectSameArray(Array.from(brow!.geometry.index!.array), sourceIndices);
        for (const name of ['normal', 'uv', 'skinIndex', 'skinWeight'])
          expectSameArray(
            Array.from(brow!.geometry.attributes[name].array),
            Array.from(fitted.attributes[name].array)
          );
        const mouth = new THREE.Mesh(helper.mouth!.geometry, helper.mouth!.material);
        head.add(mouth);
        expect(mouth.geometry.attributes.position.count).toBe(39);
        expect(mouth.material.vertexColors).toBe(true);
        expect(mouth.material.emissive.getHex()).toBe(0);
        const originalMouth = Array.from(mouth.geometry.attributes.position.array);
        const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1)),
          hit = new THREE.Vector3();
        const inverse = new THREE.Matrix4(),
          point = new THREE.Vector3();
        const headPoint = (mesh: THREE.Mesh, index: number) =>
          mesh
            .getVertexPosition(index, new THREE.Vector3())
            .applyMatrix4(mesh.matrixWorld)
            .applyMatrix4(inverse);
        const faces: THREE.Triangle[] = [];
        const refresh = () => {
          parent.updateMatrixWorld(true);
          inverse.copy(head.matrixWorld).invert();
          faces.length = 0;
          const g = skin!.geometry;
          for (let i = 0; i < g.index!.count; i += 3) {
            const f = new THREE.Triangle(
              ...([0, 1, 2].map((c) => headPoint(skin!, g.index!.getX(i + c))) as [
                THREE.Vector3,
                THREE.Vector3,
                THREE.Vector3,
              ])
            );
            if (f.getNormal(point).z > 0.5) faces.push(f);
          }
        };
        const depth = (x: number, y: number) => {
          ray.origin.set(x, y, 0.4);
          let z = -Infinity;
          for (const f of faces)
            if (ray.intersectTriangle(f.a, f.b, f.c, false, hit)) z = Math.max(z, hit.z);
          return z;
        };
        refresh();
        const browNeutral = new Map([...selected].map((i) => [i, headPoint(brow!, i)]));
        let minimum = Infinity,
          maximum = -Infinity,
          maxBrowClearanceChange = 0,
          maxScalpDelta = 0,
          maxLift = 0,
          supportedBrowPoints = 0,
          unsupportedBrowPoints = 0,
          minArea = Infinity;
        const samples = [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          [0.5, 0.5, 0],
          [0, 0.5, 0.5],
          [0.5, 0, 0.5],
          [1 / 3, 1 / 3, 1 / 3],
        ];
        for (let step = 0; step <= 20; step++) {
          helper.apply(step / 20);
          parent.updateMatrixWorld(true);
          const g = mouth.geometry,
            p = g.attributes.position;
          for (let t = 0; t < g.index!.count; t += 3) {
            const vertices = [0, 1, 2].map((c) =>
              new THREE.Vector3().fromBufferAttribute(p, g.index!.getX(t + c))
            );
            minArea = Math.min(
              minArea,
              new THREE.Triangle(
                ...(vertices as [THREE.Vector3, THREE.Vector3, THREE.Vector3])
              ).getArea()
            );
            for (const weights of samples) {
              point.set(0, 0, 0);
              vertices.forEach((v, c) => point.addScaledVector(v, weights[c]));
              const z = depth(point.x, point.y);
              minimum = Math.min(minimum, point.z - z);
              maximum = Math.max(maximum, point.z - z);
            }
          }
          for (let i = 0; i < brow!.geometry.attributes.position.count; i++) {
            const attr = brow!.geometry.attributes.position;
            if (!selected.has(i))
              for (let axis = 0; axis < 3; axis++)
                maxScalpDelta = Math.max(
                  maxScalpDelta,
                  Math.abs(attr.getComponent(i, axis) - source[i * 3 + axis])
                );
            else {
              const before = browNeutral.get(i)!,
                after = headPoint(brow!, i);
              maxLift = Math.max(maxLift, after.y - before.y);
              const beforeDepth = depth(before.x, before.y),
                afterDepth = depth(after.x, after.y);
              if (Number.isFinite(beforeDepth)) {
                expect(Number.isFinite(afterDepth)).toBe(true);
                supportedBrowPoints++;
                maxBrowClearanceChange = Math.max(
                  maxBrowClearanceChange,
                  Math.abs(after.z - afterDepth - (before.z - beforeDepth))
                );
              } else unsupportedBrowPoints++;
              const shift = after.clone().sub(before);
              expect(Math.abs(shift.x)).toBeLessThan(0.000001);
              expect(shift.length()).toBeLessThan(0.004);
            }
          }
          for (let i = 0; i < p.count; i++) {
            point.fromBufferAttribute(p, i);
            expect(g.boundingBox!.containsPoint(point)).toBe(true);
            expect(
              g.boundingSphere!.containsPoint(point),
              JSON.stringify({
                step,
                i,
                distanceSquared: g.boundingSphere!.center.distanceToSquared(point),
                radius: g.boundingSphere!.radius,
              })
            ).toBe(true);
          }
        }
        expect(minimum).toBeGreaterThan(0.00015);
        expect(maximum).toBeLessThan(0.0015);
        expect(minArea).toBeGreaterThan(1e-10);
        expect(maxLift).toBeCloseTo(0.0025, 5);
        expect(supportedBrowPoints).toBeGreaterThan(20);
        expect(maxBrowClearanceChange).toBeLessThan(0.0015);
        expect(maxScalpDelta).toBe(0);
        const mixer = new THREE.AnimationMixer(scene);
        for (const name of ['worker-idle', 'worker-walk', 'worker-inspect']) {
          mixer.stopAllAction();
          mixer.clipAction(bodies.get(body)!.animations.find((c) => c.name === name)!).play();
          for (const phase of [0.2, 0.7]) {
            mixer.setTime(phase);
            refresh();
            for (const amount of [0, 0.5, 1]) {
              helper.apply(amount);
              parent.updateMatrixWorld(true);
              for (let i = 0; i < mouth.geometry.attributes.position.count; i++) {
                point.copy(headPoint(mouth, i));
                expect(point.z - depth(point.x, point.y)).toBeGreaterThan(0.00015);
                expect(point.z - depth(point.x, point.y)).toBeLessThan(0.0015);
              }
            }
          }
        }
        // Constant expression must follow a changed Head/Neck pose too.
        mixer.stopAllAction();
        parent.updateMatrixWorld(true);
        helper.apply(0.5);
        const attachedBefore = Array.from(mouth.geometry.attributes.position.array);
        const headRotation = head.quaternion.clone(),
          neckRotation = scene.getObjectByName('Neck')!.quaternion.clone();
        head.rotation.x += 0.16;
        head.rotation.y += 0.22;
        scene.getObjectByName('Neck')!.rotation.x -= 0.2;
        refresh();
        helper.apply(0.5);
        const attachedAfter = Array.from(mouth.geometry.attributes.position.array);
        expect(
          Math.max(...attachedAfter.map((v, i) => Math.abs(v - attachedBefore[i])))
        ).toBeGreaterThan(0.00001);
        for (let t = 0; t < mouth.geometry.index!.count; t += 3) {
          const corners = [0, 1, 2].map((c) =>
            new THREE.Vector3().fromBufferAttribute(
              mouth.geometry.attributes.position,
              mouth.geometry.index!.getX(t + c)
            )
          );
          for (const weights of samples) {
            point.set(0, 0, 0);
            corners.forEach((v, c) => point.addScaledVector(v, weights[c]));
            expect(point.z - depth(point.x, point.y)).toBeGreaterThan(0.00015);
            expect(point.z - depth(point.x, point.y)).toBeLessThan(0.0015);
          }
        }
        head.quaternion.copy(headRotation);
        scene.getObjectByName('Neck')!.quaternion.copy(neckRotation);
        parent.updateMatrixWorld(true);
        helper.apply(0);
        expectSameArray(Array.from(mouth.geometry.attributes.position.array), originalMouth);
        expectSameArray(Array.from(brow!.geometry.attributes.position.array), source);
        const version = mouth.geometry.attributes.position.version;
        helper.apply(NaN);
        helper.apply(-1);
        expect(mouth.geometry.attributes.position.version).toBe(version);
        expectSameArray(Array.from(cached.attributes.position.array), cachedPositions);
        expectSameArray(Array.from(skinSource.attributes.position.array), skinPositions);
        expect(skin!.geometry).toBe(skinSource);
        let disposals = 0;
        mouth.geometry.addEventListener('dispose', () => disposals++);
        helper.dispose();
        expectSameArray(
          Array.from(neighbour.mouth!.geometry.attributes.position.array),
          neighbourPositions
        );
        neighbour.dispose();
        expect(disposals).toBe(1);
        expect(brow!.geometry).toBe(fitted);
        expectSameArray(Array.from(fitted.attributes.position.array), sourceStorage);
        fitted.dispose();
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
      });
    }
  }
  it('retains unknown and missing faces without creating guessed fittings', () => {
    const scene = new THREE.Group(),
      head = new THREE.Bone();
    head.name = 'Head';
    scene.add(head);
    const helper = createWorkerFaceExpression(scene, 'feminine', '#8f604c');
    expect(helper.mouth).toBeNull();
    helper.apply(1);
    helper.apply(Infinity);
    helper.dispose();
    expect(scene.children).toEqual([head]);
  });
});

it.each(['masculine', 'feminine'])(
  '%s route attention changes only the actual Head through walking and running',
  (body) => {
    const gltf = bodies.get(body)!,
      scene = clone(gltf.scene),
      mixer = new THREE.AnimationMixer(scene),
      pose = createSeatedWorkerPose(scene, 1);
    for (const clip of ['worker-walk', 'worker-run']) {
      mixer.stopAllAction();
      mixer.clipAction(gltf.animations.find((c) => c.name === clip)!).play();
      for (let frame = 0; frame < 24; frame++) {
        pose.restore();
        mixer.update(1 / 24);
        scene.updateMatrixWorld(true);
        const bones: THREE.Bone[] = [];
        scene.traverse((o) => {
          if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone);
        });
        const before = bones.map((b) => [
          ...b.position.toArray(),
          ...b.quaternion.toArray(),
          ...b.scale.toArray(),
        ]);
        const contacts = ['FootL', 'FootR', 'WristL', 'WristR'].map((n) =>
          scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())
        );
        const gesture = createWorkerGesture();
        gesture.lookYaw = frame % 2 ? 0.6 : -0.6;
        pose.applyWalkingLook(gesture);
        bones.forEach((b, i) => {
          if (b.name === 'Head')
            expect(b.quaternion.toArray()).toEqual(
              new THREE.Quaternion()
                .fromArray(before[i], 3)
                .multiply(
                  new THREE.Quaternion().setFromAxisAngle(
                    new THREE.Vector3(0, 1, 0),
                    gesture.lookYaw * 0.35
                  )
                )
                .toArray()
            );
          else
            expect([
              ...b.position.toArray(),
              ...b.quaternion.toArray(),
              ...b.scale.toArray(),
            ]).toEqual(before[i]);
        });
        ['FootL', 'FootR', 'WristL', 'WristR'].forEach((n, i) =>
          expect(
            scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()).distanceTo(contacts[i])
          ).toBeLessThan(1e-9)
        );
        pose.restore();
        bones.forEach((b, i) =>
          expect([
            ...b.position.toArray(),
            ...b.quaternion.toArray(),
            ...b.scale.toArray(),
          ]).toEqual(before[i])
        );
      }
    }
  }
);

function civilianClothRig(body: string) {
  const scene = clone(bodies.get(body)!.scene),
    skeletons = shareWorkerSkin(scene),
    surfaces: THREE.SkinnedMesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (
      m.isSkinnedMesh &&
      m.parent?.name === 'Worker_Body' &&
      !Array.isArray(m.material) &&
      m.material.name !== 'Skin'
    ) {
      m.geometry = softenWorkerFaceNormals(m.geometry)!;
      surfaces.push(m);
    }
  });
  return { scene, skeletons, surfaces };
}
it.each(['masculine', 'feminine'])(
  '%s civilian tailoring keeps original buffers and skin while adding supported detail in the same draw',
  (body) => {
    const { scene, surfaces } = civilianClothRig(body),
      owned: THREE.BufferGeometry[] = [];
    for (const [material, kind] of [
      ['Worker_Vest', 'collar'],
      [body === 'masculine' ? 'LightBrown' : 'White', 'shirt'],
    ] as const) {
      const mesh = surfaces.find((m) => (m.material as THREE.Material).name === material)!,
        source = mesh.geometry;
      const g = createWorkerShirtTrim(mesh, kind);
      expect(g).not.toBeNull();
      if (!g) throw Error('No fitted ' + kind);
      owned.push(g);
      const d = g.userData.workerTailoring;
      expect(d.addedTriangles).toBeGreaterThan(3);
      expect(d.addedTriangles).toBeLessThan(400);
      expect(d.maxDiscardedWeight).toBe(0);
      expect(d.attachment).toBe('source-vertex');
      expectSameArray(g.index!.array.slice(0, source.index!.count), source.index!.array);
      for (const [name, attribute] of Object.entries(source.attributes)) {
        const actual = g.attributes[name];
        expect(actual.array.constructor).toBe(attribute.array.constructor);
        expect(actual.itemSize).toBe(attribute.itemSize);
        expect(actual.normalized).toBe(attribute.normalized);
        expect((actual as THREE.BufferAttribute).gpuType).toBe(
          attribute instanceof THREE.InterleavedBufferAttribute
            ? THREE.FloatType
            : attribute.gpuType
        );
        // The GLB interleaves position/UV data. mergeGeometries deinterleaves;
        // every logical component, rather than unrelated backing-buffer fields,
        // must survive in the original vertex range.
        for (let vertex = 0; vertex < attribute.count; vertex++)
          for (let component = 0; component < attribute.itemSize; component++)
            expect(actual.getComponent(vertex, component)).toBe(
              attribute.getComponent(vertex, component)
            );
      }
      expect(
        Array.from(g.attributes.color.array.slice(0, d.baseVertices * 3)).every((v) => v === 1)
      ).toBe(true);
      for (const a of Object.values(g.attributes))
        expect(Array.from(a.array).every(Number.isFinite)).toBe(true);
      const weight = g.attributes.skinWeight;
      for (let i = d.baseVertices; i < weight.count; i++)
        expect([0, 1, 2, 3].reduce((sum, c) => sum + weight.getComponent(i, c), 0)).toBeCloseTo(
          1,
          6
        );
      const normal = g.attributes.normal;
      for (let i = d.baseVertices; i < normal.count; i++)
        expect(new THREE.Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 5);
      expect(mesh.geometry).toBe(source);
      mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone();
      (mesh.material as THREE.MeshStandardMaterial).vertexColors = true;
      mesh.geometry = g;
      mesh.castShadow = true;
    }
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) m.castShadow = !m.parent?.name.includes('Worker_Feet');
    });
    const lod = createWorkerBodyLod(scene);
    expect(lod).not.toBeNull();
    expect(lod!.meshes).toHaveLength(2);
    for (const mesh of lod!.meshes)
      for (const key of ['position', 'normal', 'skinIndex', 'skinWeight'])
        expect((mesh.geometry.attributes[key] as THREE.BufferAttribute).gpuType).toBe(
          THREE.FloatType
        );
    expect(lod!.meshes.reduce((sum, m) => sum + m.geometry.attributes.position.count, 0)).toBe(
      lod!.sources.reduce((sum, m) => sum + m.geometry.attributes.position.count, 0)
    );
    lod!.dispose();
    owned.forEach((g) => g.dispose());
  }
);

for (const body of ['masculine', 'feminine'])
  for (const mode of ['walk', 'run', 'idle', 'break', 'bake', 'garden'])
    it(`${body} civilian tailoring stays against independently posed source surfaces during ${mode}`, () => {
      const { scene, surfaces } = civilianClothRig(body),
        wrapper = new THREE.Group(),
        height = body === 'masculine' ? 1.08 : 0.95;
      wrapper.position.set(4, 0.4, -6);
      wrapper.rotation.y = 0.9;
      wrapper.scale.set(0.96, height, 1.06);
      wrapper.add(scene);
      wrapper.updateMatrixWorld(true);
      const pairs = ['Worker_Vest', body === 'masculine' ? 'LightBrown' : 'White'].map(
        (name, i) => {
          const source = surfaces.find((m) => (m.material as THREE.Material).name === name)!,
            geometry = createWorkerShirtTrim(source, i === 0 ? 'collar' : 'shirt');
          expect(geometry).not.toBeNull();
          if (!geometry) throw Error('Missing real trim');
          const trim = new THREE.SkinnedMesh(geometry, source.material);
          trim.position.copy(source.position);
          trim.quaternion.copy(source.quaternion);
          trim.scale.copy(source.scale);
          trim.bindMode = source.bindMode;
          trim.bind(source.skeleton, source.bindMatrix);
          trim.bindMatrixInverse.copy(source.bindMatrixInverse);
          source.parent!.add(trim);
          return { source, trim };
        }
      );
      const mixer = new THREE.AnimationMixer(scene),
        clip = bodies
          .get(body)!
          .animations.find(
            (c) => c.name === 'worker-' + (mode === 'bake' || mode === 'garden' ? 'break' : mode)
          )!;
      mixer.clipAction(clip).play();
      const pose = createSeatedWorkerPose(scene, height),
        gesture = createWorkerGesture(),
        point = new THREE.Vector3(),
        closest = new THREE.Vector3(),
        candidate = new THREE.Vector3(),
        normal = new THREE.Vector3();
      const samples = [
        [1 / 3, 1 / 3, 1 / 3],
        [0.6, 0.2, 0.2],
        [0.2, 0.6, 0.2],
        [0.2, 0.2, 0.6],
        [0, 0.5, 0.5],
        [0.5, 0, 0.5],
        [0.5, 0.5, 0],
      ];
      let minimum = Infinity,
        maximum = 0,
        count = 0,
        worst = '';
      for (let frame = 0; frame < 8; frame++) {
        pose.restore();
        mixer.setTime(((frame + 0.23) / 8) * clip.duration);
        wrapper.updateMatrixWorld(true);
        if (mode === 'bake')
          pose.applyTask('bake', sampleWorkerGesture('bake', frame * 0.8, gesture));
        if (mode === 'garden')
          pose.applyGarden(true, sampleWorkerGesture('garden', frame * 0.8, gesture), 1 / 30, true);
        wrapper.updateMatrixWorld(true);
        for (const { source, trim } of pairs) {
          const g = source.geometry,
            vertices = Array.from({ length: g.attributes.position.count }, (_, i) =>
              source.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(source.matrixWorld)
            ),
            donors: THREE.Triangle[] = [];
          for (let i = 0; i < g.index!.count; i += 3) {
            const ids = [0, 1, 2].map((c) => g.index!.getX(i + c));
            donors.push(new THREE.Triangle(vertices[ids[0]], vertices[ids[1]], vertices[ids[2]]));
          }
          const boxes = donors.map((t) => new THREE.Box3().setFromPoints([t.a, t.b, t.c]));
          const detail = trim.geometry,
            d = detail.userData.workerTailoring,
            posed = new Map<number, THREE.Vector3>();
          for (let i = d.baseIndices; i < detail.index!.count; i += 3) {
            const ids = [0, 1, 2].map((c) => detail.index!.getX(i + c));
            for (const id of ids)
              if (!posed.has(id))
                posed.set(
                  id,
                  trim.getVertexPosition(id, new THREE.Vector3()).applyMatrix4(trim.matrixWorld)
                );
            const triangle = ids.map((id) => posed.get(id)!);
            for (const weights of samples) {
              point.set(0, 0, 0);
              triangle.forEach((p, i) => point.addScaledVector(p, weights[i]));
              let distance = Infinity,
                nearest = -1;
              for (let i = 0; i < donors.length; i++) {
                if (boxes[i].distanceToPoint(point) > distance) continue;
                donors[i].closestPointToPoint(point, candidate);
                const next = candidate.distanceTo(point);
                if (next < distance) {
                  distance = next;
                  nearest = i;
                  closest.copy(candidate);
                }
              }
              expect(nearest).toBeGreaterThanOrEqual(0);
              donors[nearest].getNormal(normal);
              const signed = point.clone().sub(closest).dot(normal);
              count++;
              maximum = Math.max(maximum, distance);
              if (signed < minimum) {
                minimum = signed;
                worst = `${body}/${mode}/frame${frame}/${d.kind}/face${(i - d.baseIndices) / 3}`;
              }
            }
          }
        }
      }
      expect(count).toBeGreaterThan(400);
      expect(minimum, `${worst}, max distance ${maximum}`).toBeGreaterThan(-0.0001);
      expect(maximum, `${body}/${mode}`).toBeLessThan(0.012);
      pose.restore();
      pairs.forEach((p) => p.trim.geometry.dispose());
    });

it.each([undefined, THREE.FloatType, THREE.IntType])(
  'distant clothing preserves mixed-layout skin values and explicit GPU type %s',
  (gpuType) => {
    const { scene } = civilianClothRig('masculine'),
      sources: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.geometry = m.geometry.clone();
      const original = m.geometry.attributes.skinIndex;
      if (sources.length % 2 === 0) {
        const data = new Uint8Array(original.count * 6);
        for (let i = 0; i < original.count; i++)
          for (let c = 0; c < 4; c++) data[i * 6 + 1 + c] = original.getComponent(i, c);
        m.geometry.setAttribute(
          'skinIndex',
          new THREE.InterleavedBufferAttribute(
            new THREE.InterleavedBuffer(data, 6),
            4,
            1,
            original.normalized
          )
        );
      }
      Object.assign(m.geometry.attributes.skinIndex, { gpuType });
      m.castShadow = true;
      sources.push(m);
    });
    const before = sources.map((m) => m.geometry.attributes.skinIndex),
      values = before.flatMap((a) =>
        Array.from({ length: a.count * 4 }, (_, i) => a.getComponent(Math.floor(i / 4), i % 4))
      ),
      lod = createWorkerBodyLod(scene);
    expect(lod).not.toBeNull();
    expect(lod!.meshes).toHaveLength(1);
    const result = lod!.meshes[0].geometry.attributes.skinIndex as THREE.BufferAttribute;
    expect(result.gpuType).toBe(gpuType ?? THREE.FloatType);
    expectSameArray(Array.from(result.array), values);
    sources.forEach((m, i) => {
      expect(m.geometry.attributes.skinIndex).toBe(before[i]);
      expect((before[i] as THREE.BufferAttribute).gpuType).toBe(gpuType);
    });
    lod!.dispose();
    sources.forEach((m) => m.geometry.dispose());
  }
);

it('keeps genuinely incompatible explicit integer/float skin uploads on their complete near bodies', () => {
  const { scene } = civilianClothRig('masculine'),
    geometry: THREE.BufferGeometry[] = [];
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.geometry = m.geometry.clone();
    Object.assign(m.geometry.attributes.skinIndex, {
      gpuType: geometry.length === 0 ? THREE.IntType : THREE.FloatType,
    });
    geometry.push(m.geometry);
    m.castShadow = true;
  });
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect(createWorkerBodyLod(scene)).toBeNull();
    expect(error.mock.calls.flat().join(' ')).toContain('gpuType must be consistent');
    expect(scene.getObjectByName('worker-distant-body')).toBeUndefined();
  } finally {
    error.mockRestore();
    geometry.forEach((g) => g.dispose());
  }
});

it.each(['masculine', 'feminine'])(
  '%s actual arm finish reduces tube seams while retaining hands, skin, poses and distant normals',
  (body) => {
    const scene = clone(bodies.get(body)!.scene),
      skeletons = shareWorkerSkin(scene),
      wrapper = new THREE.Group();
    wrapper.position.set(5, 0.3, -4);
    wrapper.rotation.y = 0.7;
    wrapper.scale.set(0.96, 1.07, 1.02);
    wrapper.add(scene);
    wrapper.updateMatrixWorld(true);
    let skin: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        m.isSkinnedMesh &&
        m.parent?.name === 'Worker_Body' &&
        !Array.isArray(m.material) &&
        m.material.name === 'Skin'
      )
        skin = m;
    });
    const mesh = skin!,
      source = mesh.geometry,
      sourceNormals = source.attributes.normal.array.slice(),
      joints = source.attributes.skinIndex,
      weights = source.attributes.skinWeight,
      armJoints = mesh.skeleton.bones.flatMap((b, i) =>
        /^(UpperArm|LowerArm)[LR]$/.test(b.name) ? [i] : []
      ),
      old = softenWorkerFaceNormals(source)!,
      finished = softenWorkerFaceNormals(source, armJoints)!;
    expect(armJoints).toHaveLength(4);
    for (const name of Object.keys(source.attributes).filter((n) => n !== 'normal'))
      expectSameArray(finished.attributes[name].array, source.attributes[name].array);
    expectSameArray(finished.index!.array, source.index!.array);
    const armWeight = (i: number) =>
        [0, 1, 2, 3].reduce(
          (sum, c) =>
            sum + (armJoints.includes(joints.getComponent(i, c)) ? weights.getComponent(i, c) : 0),
          0
        ),
      groups = new Map<string, number[]>(),
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    let changed = 0,
      hands = 0,
      fingers = 0,
      before = 0,
      after = 0,
      edges = 0;
    for (let i = 0; i < source.attributes.position.count; i++) {
      const n = new THREE.Vector3().fromBufferAttribute(finished.attributes.normal, i);
      expect(n.length()).toBeCloseTo(1, 5);
      const delta = n.distanceTo(a.fromBufferAttribute(old.attributes.normal, i));
      if (armWeight(i) <= 0.25) {
        expect(delta).toBeLessThan(1e-7);
        hands++;
      }
      const fingerWeight = [0, 1, 2, 3].reduce(
        (sum, c) =>
          sum +
          (/Thumb|Index|Middle|Ring|Pinky/.test(
            mesh.skeleton.bones[joints.getComponent(i, c)]?.name ?? ''
          )
            ? weights.getComponent(i, c)
            : 0),
        0
      );
      if (fingerWeight > 0.1) {
        expect(delta).toBeLessThan(1e-7);
        fingers++;
      }
      if (delta > 1e-4) changed++;
      if (armWeight(i) < 0.85) continue;
      const key = [0, 1, 2]
        .map((c) => Math.round(source.attributes.position.getComponent(i, c) * 1e5))
        .join(',');
      const group = groups.get(key);
      if (group) group.push(i);
      else groups.set(key, [i]);
    }
    for (const group of groups.values())
      for (const i of group)
        for (const j of group) {
          if (i >= j) continue;
          const dot = a
            .fromBufferAttribute(source.attributes.normal, i)
            .dot(b.fromBufferAttribute(source.attributes.normal, j));
          if (dot < Math.cos((68 * Math.PI) / 180) || dot > 0.999) continue;
          before += a
            .fromBufferAttribute(old.attributes.normal, i)
            .angleTo(b.fromBufferAttribute(old.attributes.normal, j));
          after += a
            .fromBufferAttribute(finished.attributes.normal, i)
            .angleTo(b.fromBufferAttribute(finished.attributes.normal, j));
          edges++;
        }
    expect(changed).toBeGreaterThan(200);
    expect(hands).toBeGreaterThan(3000);
    expect(fingers).toBeGreaterThan(3500);
    expect(edges).toBeGreaterThan(100);
    expect(after, JSON.stringify({ body, before, after, edges, changed, hands })).toBeLessThan(
      before * 0.55
    );
    mesh.geometry = finished;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) m.castShadow = !m.parent?.name.includes('Worker_Feet');
    });
    const lod = createWorkerBodyLod(scene);
    expect(lod).not.toBeNull();
    expect(lod!.meshes).toHaveLength(2);
    const far = lod!.meshes.find((m) => m.castShadow)!;
    let offset = 0;
    for (const m of lod!.sources.filter((m) => m.castShadow)) {
      if (m === mesh) break;
      offset += m.geometry.attributes.position.count;
    }
    for (let i = 0; i < finished.attributes.normal.count; i++)
      for (let c = 0; c < 3; c++)
        expect(far.geometry.attributes.normal.getComponent(offset + i, c)).toBe(
          finished.attributes.normal.getComponent(i, c)
        );
    const control = new THREE.SkinnedMesh(source, mesh.material);
    control.position.copy(mesh.position);
    control.quaternion.copy(mesh.quaternion);
    control.scale.copy(mesh.scale);
    control.bindMode = mesh.bindMode;
    control.bind(mesh.skeleton, mesh.bindMatrix);
    control.bindMatrixInverse.copy(mesh.bindMatrixInverse);
    mesh.parent!.add(control);
    const mixer = new THREE.AnimationMixer(scene),
      pose = createSeatedWorkerPose(scene, 1.07),
      gesture = createWorkerGesture();
    let samples = 0,
      movement = 0;
    const first = new THREE.Vector3();
    for (const mode of ['walk', 'run', 'idle', 'break', 'bake', 'garden']) {
      mixer.stopAllAction();
      const clip = bodies
        .get(body)!
        .animations.find(
          (c) => c.name === 'worker-' + (['bake', 'garden'].includes(mode) ? 'break' : mode)
        )!;
      mixer.clipAction(clip).play();
      for (let frame = 0; frame < 6; frame++) {
        pose.restore();
        mixer.setTime(((frame + 0.2) / 6) * clip.duration);
        wrapper.updateMatrixWorld(true);
        if (mode === 'bake')
          pose.applyTask('bake', sampleWorkerGesture('bake', frame * 0.6, gesture));
        if (mode === 'garden')
          pose.applyGarden(true, sampleWorkerGesture('garden', frame * 0.6, gesture), 1 / 30, true);
        wrapper.updateMatrixWorld(true);
        for (let i = 0; i < finished.attributes.position.count; i += 11) {
          mesh.getVertexPosition(i, a).applyMatrix4(mesh.matrixWorld);
          control.getVertexPosition(i, b).applyMatrix4(control.matrixWorld);
          expect(a.distanceTo(b)).toBeLessThan(1e-9);
          far.getVertexPosition(offset + i, b).applyMatrix4(far.matrixWorld);
          expect(a.distanceTo(b)).toBeLessThan(1e-6);
          samples++;
          if (i === 0) {
            if (!movement && samples === 1) first.copy(a);
            else movement = Math.max(movement, a.distanceTo(first));
          }
        }
      }
    }
    expect(samples).toBeGreaterThan(10000);
    expect(movement).toBeGreaterThan(0.01);
    expect(mesh.geometry).toBe(finished);
    expect(source.attributes.normal).not.toBe(finished.attributes.normal);
    expectSameArray(source.attributes.normal.array, sourceNormals);
    pose.restore();
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
    control.removeFromParent();
    lod!.dispose();
    old.dispose();
    finished.dispose();
    skeletons.forEach((s) => s.dispose());
  }
);

for (const body of ['masculine', 'feminine'])
  for (const height of [0.95, 1.08])
    it(`${body}/${height} laboratory coat retains anatomical support, vents and distant skin through actual motions`, () => {
      const asset = bodies.get(body)!,
        scene = clone(asset.scene),
        wrapper = new THREE.Group();
      wrapper.scale.set(0.96, height, 1.06);
      wrapper.rotation.y = 0.9;
      wrapper.position.set(4, 0.4, -6);
      wrapper.add(scene);
      const skeletons = shareWorkerSkin(scene),
        inverses = skeletons[0].boneInverses.map((m) => m.elements.slice());
      const sources: THREE.SkinnedMesh[] = [];
      scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (m.isSkinnedMesh) {
          sources.push(m);
          m.castShadow = !m.parent?.name.includes('Worker_Feet');
        }
      });
      const sourceBytes = sources.map((m) =>
        Object.fromEntries(
          Object.entries(m.geometry.attributes).map(([k, a]) => [k, Array.from(a.array)])
        )
      );
      scene.updateMatrixWorld(true);
      const lineage: { mesh: THREE.SkinnedMesh; face: number }[] = [];
      const traced = createWorkerLabCoatGeometry(
        sources.find((m) => m.parent?.name === 'Worker_Body')!,
        (triangle, mesh, face) => {
          lineage[triangle] = { mesh, face };
        }
      )!;
      const coat = createWorkerLabCoat(scene)!;
      expect(coat).not.toBeNull();
      expectSameArray(coat.geometry.attributes.position.array, traced.attributes.position.array);
      expectSameArray(coat.geometry.index!.array, traced.index!.array);
      coat.geometry.dispose();
      coat.geometry = traced;
      expect(lineage).toHaveLength(traced.userData.labCoatFit.bridgeStart);
      expect(coat.skeleton).toBe(skeletons[0]);
      expect(coat.material).toMatchObject({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0,
        map: null,
        transparent: false,
      });
      const g = coat.geometry,
        p = g.attributes.position,
        fit = g.userData.labCoatFit;
      expect(g.attributes.skinIndex.array).toBeInstanceOf(Uint8Array);
      expect(fit.sourceSupported).toBe(true);
      expect(fit.bridgeCount).toBeGreaterThan(10);
      const seamIds = new Set<number>([
        ...fit.lowerHem,
        ...fit.upperHem.map((v: { id: number }) => v.id),
      ]);
      for (let t = fit.bridgeStart * 3; t < g.index!.count; t++)
        expect(seamIds.has(g.index!.getX(t))).toBe(true);
      const edges = new Map<string, number>();
      for (let t = 0; t < g.index!.count; t += 3)
        for (let k = 0; k < 3; k++) {
          const i = g.index!.getX(t + k),
            j = g.index!.getX(t + ((k + 1) % 3)),
            key = [Math.min(i, j), Math.max(i, j)].join(',');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      for (let i = 0; i < fit.lowerHem.length; i++) {
        const ids = [fit.lowerHem[i], fit.lowerHem[(i + 1) % fit.lowerHem.length]].sort(
          (a: number, b: number) => a - b
        );
        expect(edges.get(ids.join(',')), 'sewn lower edge has both tail and bridge').toBe(2);
      }
      expect(fit.maxDiscardedWeight).toBeLessThan(0.02);
      expect(fit.tailCount).toBeGreaterThan(200);
      expect(g.index!.count / 3).toBeLessThan(1300);
      for (let i = 0; i < p.count; i++) {
        expect([p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite)).toBe(true);
        expect(
          [0, 1, 2, 3].reduce((s, k) => s + g.attributes.skinWeight.getComponent(i, k), 0)
        ).toBeCloseTo(1, 6);
      }
      const lod = createWorkerBodyLod(scene)!;
      expect(lod.meshes).toHaveLength(2);
      const far = lod.meshes.find((m) => m.castShadow === coat.castShadow)!,
        parts = lod.sources.filter((m) => m.castShadow === coat.castShadow),
        offset = parts
          .slice(0, parts.indexOf(coat))
          .reduce((s, m) => s + m.geometry.attributes.position.count, 0);
      const refs: { mesh: THREE.SkinnedMesh; ids: number[] }[] = [];
      for (const mesh of sources) {
        if (!/Worker_(Body|Legs)$/.test(mesh.parent?.name ?? '')) continue;
        const a = mesh.geometry.attributes.position,
          index = mesh.geometry.index;
        for (let t = 0; t < (index?.count ?? a.count); t += 3) {
          const ids = [0, 1, 2].map((k) => index?.getX(t + k) ?? t + k),
            ys = ids.map((i) => a.getY(i));
          if (
            Math.min(...ys) < fit.top + 0.15 &&
            Math.max(...ys) > fit.top - 0.035 &&
            ids.every((i) => Math.abs(a.getX(i)) < 0.3)
          )
            refs.push({ mesh, ids });
        }
      }
      const mixer = new THREE.AnimationMixer(scene),
        pose = createSeatedWorkerPose(
          scene,
          height,
          0.96,
          asset.animations.find((c) => c.name === 'worker-break')
        );
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3(),
        centre = new THREE.Vector3(),
        normal = new THREE.Vector3(),
        support = new THREE.Triangle(),
        closest = new THREE.Vector3();
      let minClearance = Infinity,
        maxClearance = -Infinity,
        measured = 0;
      let worst: unknown;
      for (const name of [
        'worker-idle',
        'worker-walk',
        'worker-run',
        'worker-sample',
        'worker-break',
      ]) {
        const clip = asset.animations.find((c) => c.name === name)!;
        mixer.stopAllAction();
        mixer.clipAction(clip).play();
        for (const fraction of [0, 0.25, 0.5, 0.75]) {
          pose.restore();
          mixer.setTime(clip.duration * fraction);
          if (name === 'worker-break') pose.apply();
          if (name === 'worker-sample') pose.applyDuty('sample', createWorkerGesture(), 1);
          wrapper.updateMatrixWorld(true);
          scene.traverse((o) => {
            const m = o as THREE.SkinnedMesh;
            if (m.isSkinnedMesh) {
              m.skeleton.update();
              m.computeBoundingSphere();
            }
          });
          for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 45))) {
            coat.getVertexPosition(i, a).applyMatrix4(coat.matrixWorld);
            far.getVertexPosition(offset + i, b).applyMatrix4(far.matrixWorld);
            expect(a.distanceTo(b)).toBeLessThan(2e-6);
          }
          for (
            let t = 0;
            t < g.index!.count;
            t += Math.max(3, Math.floor(g.index!.count / 38 / 3) * 3)
          ) {
            if (t / 3 >= fit.bridgeStart) continue;
            const ids = [0, 1, 2].map((k) => g.index!.getX(t + k));
            coat.getVertexPosition(ids[0], a).applyMatrix4(coat.matrixWorld);
            coat.getVertexPosition(ids[1], b).applyMatrix4(coat.matrixWorld);
            coat.getVertexPosition(ids[2], c).applyMatrix4(coat.matrixWorld);
            normal.subVectors(b, a).cross(c.clone().sub(a)).normalize();
            if (normal.lengthSq() < 0.5) continue;
            centre
              .copy(a)
              .add(b)
              .add(c)
              .multiplyScalar(1 / 3);
            // A folded same-side thigh can occlude a long ray in a seated
            // pose. Compare each clipped cloth triangle with its actual donor,
            // rather than mistaking a foreground leg for local penetration.
            const donor = lineage[t / 3],
              donorIndex = donor.mesh.geometry.index;
            for (const [k, vertex] of [support.a, support.b, support.c].entries())
              donor.mesh
                .getVertexPosition(
                  donorIndex?.getX(donor.face * 3 + k) ?? donor.face * 3 + k,
                  vertex
                )
                .applyMatrix4(donor.mesh.matrixWorld);
            support.getNormal(normal);
            if (normal.lengthSq() < 0.5) continue;
            support.closestPointToPoint(centre, closest);
            const distance = centre.clone().sub(closest).dot(normal);
            if (distance < minClearance)
              worst = { name, fraction, t, donor: donor.mesh.name, face: donor.face, distance };
            minClearance = Math.min(minClearance, distance);
            maxClearance = Math.max(maxClearance, centre.distanceTo(closest));
            measured++;
          }
          for (const v of fit.upperHem as { id: number; vertex: number; mesh: string }[]) {
            const donor = sources.find((m) => m.name === v.mesh)!;
            donor.getVertexPosition(v.vertex, a).applyMatrix4(donor.matrixWorld);
            coat.getVertexPosition(v.id, b).applyMatrix4(coat.matrixWorld);
            expect(
              a.distanceTo(b),
              'upper hem stays on its actual original attachment'
            ).toBeLessThan(0.006);
          }
          const surfaces = refs.map(
            ({ mesh, ids }) =>
              new THREE.Triangle(
                ...(ids.map((i) =>
                  mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)
                ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3])
              )
          );
          for (let t = fit.bridgeStart * 3; t < g.index!.count; t += 9) {
            const points = [0, 1, 2].map((k) =>
              coat
                .getVertexPosition(g.index!.getX(t + k), new THREE.Vector3())
                .applyMatrix4(coat.matrixWorld)
            );
            centre
              .copy(points[0])
              .add(points[1])
              .add(points[2])
              .multiplyScalar(1 / 3);
            let best = Infinity,
              signed = 0;
            for (const surface of surfaces) {
              surface.closestPointToPoint(centre, closest);
              const distance = centre.distanceTo(closest);
              if (distance < best) {
                best = distance;
                signed = centre.clone().sub(closest).dot(surface.getNormal(normal));
              }
            }
            if (signed < minClearance) worst = { name, fraction, bridge: t / 3, signed, best };
            minClearance = Math.min(minClearance, signed);
            maxClearance = Math.max(maxClearance, best);
            measured++;
          }
        }
      }
      expect(measured).toBeGreaterThan(300);
      expect(
        minClearance,
        'anatomical source intrudes through coat ' + JSON.stringify(worst)
      ).toBeGreaterThan(-0.006);
      expect(maxClearance, 'coat stands excessively off its support').toBeLessThan(0.065);
      expect(skeletons[0].boneInverses.map((m) => m.elements)).toEqual(inverses);
      sources.forEach((m, i) => {
        for (const [k, values] of Object.entries(sourceBytes[i]))
          expectSameArray(Array.from(m.geometry.attributes[k].array), values);
      });
      const camera = new THREE.PerspectiveCamera();
      camera.position.set(4, 2, 140);
      lod.update(camera);
      expect(coat.visible).toBe(false);
      camera.position.set(4, 2, -4);
      for (let i = 0; i < 12; i++) lod.update(camera);
      expect(coat.visible).toBe(true);
      console.log(
        'LAB_COAT_FIT',
        JSON.stringify({
          body,
          height,
          vertices: p.count,
          triangles: g.index!.count / 3,
          minClearance,
          maxClearance,
          measured,
          discarded: fit.maxDiscardedWeight,
        })
      );
      pose.restore();
      mixer.stopAllAction();
      lod.dispose();
      coat.geometry.dispose();
      coat.material.dispose();
      skeletons.forEach((s) => s.dispose());
    });

describe('actual supported handheld work', () => {
  for (const body of ['masculine', 'feminine'])
    for (const tool of ['clipboard', 'tablet', 'sample-kit'] as const)
      it(`${body} ${tool} meets its real support with a raised fixed-length hand and exact restore`, () => {
        const asset = bodies.get(body)!;
        for (const height of [0.95, 1.08]) {
          const scene = clone(asset.scene),
            wrapper = new THREE.Group(),
            width = height === 0.95 ? 0.96 : 1.06;
          wrapper.position.set(3, 0.2, -2);
          wrapper.rotation.y = 0.73;
          wrapper.scale.set(width, height, width);
          wrapper.add(scene);
          const mixer = new THREE.AnimationMixer(scene),
            action =
              tool === 'sample-kit' ? 'sample' : tool === 'clipboard' ? 'supervise' : 'inspect';
          mixer.clipAction(asset.animations.find((c) => c.name === 'worker-' + action)!).play();
          mixer.setTime(0.1);
          wrapper.updateMatrixWorld(true);
          const pose = createSeatedWorkerPose(scene, height, width, undefined, tool),
            hand = createWorkerHandPose(scene, asset.animations),
            mount = createWorkerHandheldMount(scene, tool)!;
          expect(mount).not.toBeNull();
          const holder = new THREE.Group();
          holder.position.fromArray(mount.position);
          holder.rotation.fromArray(mount.rotation);
          holder.scale.fromArray(mount.scale);
          scene.getObjectByName('WristL')!.add(holder);
          const geometry =
            tool === 'clipboard'
              ? WORKER_TOOL_GEOMETRIES.clipboard.board
              : tool === 'tablet'
                ? WORKER_TOOL_GEOMETRIES.tablet.body
                : WORKER_TOOL_GEOMETRIES.sampleKit.tray;
          const mesh = new THREE.Mesh(geometry);
          holder.add(mesh);
          geometry.computeBoundingBox();
          const originalBones: THREE.Object3D[] = [];
          scene.traverse((o) => {
            if (o.type === 'Bone') originalBones.push(o);
          });
          const state = () =>
            originalBones.flatMap((o) => [
              ...o.position.toArray(),
              ...o.quaternion.toArray(),
              ...o.scale.toArray(),
            ]);
          const point = (name: string) =>
            scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
          for (const time of [0, 0.37, 0.8, 2, 4.7, 7.5]) {
            mixer.setTime(time);
            wrapper.updateMatrixWorld(true);
            const source = state(),
              feet = [point('FootL'), point('FootR')],
              armScale = scene.getObjectByName('LowerArmL')!.scale.clone();
            const gesture = sampleWorkerGesture(action, time, createWorkerGesture());
            pose.applyDuty(action, gesture, 1);
            hand.apply(
              { activity: 'working', groundSpeed: 0, seated: false, phase: 0, enabled: true },
              tool,
              gesture,
              0.1
            );
            wrapper.updateMatrixWorld(true);
            const palm = point('Middle1L').lerp(point('Middle2L'), 0.5),
              local = mesh.worldToLocal(palm.clone()),
              nearest = local.clone().clamp(geometry.boundingBox!.min, geometry.boundingBox!.max);
            mesh.localToWorld(nearest);
            expect(palm.distanceTo(nearest)).toBeLessThan(0.012);
            expect(palm.y - point('Hips').y).toBeGreaterThan(0.18);
            expect(point('Middle4L').y - palm.y).toBeGreaterThan(-0.015);
            expect(scene.getObjectByName('LowerArmL')!.scale.distanceTo(armScale)).toBeLessThan(
              1e-10
            );
            feet.forEach((p, i) =>
              expect(point(i ? 'FootR' : 'FootL').distanceTo(p)).toBeLessThan(1e-9)
            );
            const normal = new THREE.Vector3(
              0,
              tool === 'sample-kit' ? 1 : 0,
              tool === 'sample-kit' ? 0 : 1
            ).transformDirection(mesh.matrixWorld);
            if (tool === 'sample-kit') expect(normal.y).toBeGreaterThan(0.999);
            else expect(normal.dot(point('Head').sub(palm).normalize())).toBeGreaterThan(0.6);
            hand.restore();
            pose.restore();
            expect(state()).toEqual(source);
            for (const weight of [0, 0.25, 0.65, 1]) {
              pose.applyDuty(action, gesture, weight, true);
              feet.forEach((p, i) =>
                expect(point(i ? 'FootR' : 'FootL').distanceTo(p)).toBeLessThan(1e-9)
              );
              pose.restore();
              expect(state()).toEqual(source);
            }
          }
          holder.remove(mesh);
          scene.getObjectByName('WristL')!.remove(holder);
          (mesh.material as THREE.Material).dispose();
          mixer.stopAllAction();
          mixer.uncacheRoot(scene);
        }
      });
});

it('gives paid briefing a quiet attention sample without work or greeting channels', () => {
  const gesture = sampleWorkerGesture('briefing', 3, createWorkerGesture());
  expect(gesture.lookPitch).toBeGreaterThan(0.06);
  expect(gesture.workStroke).toBe(0);
  expect(gesture.workCheck).toBe(0);
  expect(gesture.greetingLift).toBe(0);
  const dwells = [6, 7.5, 9].map((t) => {
    sampleWorkerGesture('briefing', t, gesture);
    return [gesture.lookYaw, gesture.lookPitch, gesture.idleSettle];
  });
  expect(dwells[0]).toEqual(dwells[1]);
  expect(dwells[1]).toEqual(dwells[2]);
  for (const t of [NaN, Infinity, -Infinity, ...Array.from({ length: 240 }, (_, n) => n / 4)]) {
    expect(sampleWorkerGesture('briefing', t, gesture)).toBe(gesture);
    expect(Object.values(gesture).every(Number.isFinite)).toBe(true);
    expect(Math.abs(gesture.lookYaw)).toBeLessThanOrEqual(0.13);
    expect(gesture.lookPitch).toBeGreaterThanOrEqual(0.018);
    expect(gesture.lookPitch).toBeLessThanOrEqual(0.103000001);
    expect(Math.abs(gesture.idleSettle)).toBeLessThanOrEqual(0.006);
    expect([
      gesture.workStroke,
      gesture.workCheck,
      gesture.toolY,
      gesture.toolZ,
      gesture.greetingLift,
      gesture.greetingWave,
    ]).toEqual([0, 0, 0, 0, 0, 0]);
  }
  expect(sampleWorkerGesture('briefing', 2, gesture).lookYaw).toBeGreaterThan(0.1);
  expect(sampleWorkerGesture('briefing', 12, gesture).lookYaw).toBeLessThan(-0.08);
});

it.each(['masculine', 'feminine'])(
  '%s briefing attention changes the real head while restoring the incoming rig and keeping boots planted',
  (body) => {
    const gltf = bodies.get(body)!,
      scene = clone(gltf.scene),
      mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(gltf.animations.find((clip) => clip.name === 'worker-idle')!).play();
    const pose = createSeatedWorkerPose(scene),
      gesture = createWorkerGesture();
    const head = scene.getObjectByName('Head')!,
      abdomen = scene.getObjectByName('Abdomen')!,
      point = new THREE.Vector3();
    let largestHeadChange = 0;
    for (let frame = 0; frame < 240; frame++) {
      mixer.update(1 / 12);
      scene.updateMatrixWorld(true);
      const feet = ['FootL', 'FootR'].map((name) =>
        scene.getObjectByName(name)!.getWorldPosition(point).clone()
      );
      const incomingHead = head.quaternion.clone(),
        incomingAbdomen = abdomen.quaternion.clone();
      sampleWorkerGesture('briefing', frame / 12, gesture);
      pose.applyIdle(gesture);
      largestHeadChange = Math.max(largestHeadChange, head.quaternion.angleTo(incomingHead));
      for (const [i, name] of ['FootL', 'FootR'].entries())
        expect(
          scene.getObjectByName(name)!.getWorldPosition(point).distanceTo(feet[i])
        ).toBeLessThan(0.000001);
      pose.restore();
      expect(head.quaternion.angleTo(incomingHead)).toBeLessThan(0.000001);
      expect(abdomen.quaternion.angleTo(incomingAbdomen)).toBeLessThan(0.000001);
    }
    expect(largestHeadChange).toBeGreaterThan(0.1);
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
);

it('seated rest has a slower breath and held asymmetric resettles with long quiet dwells', () => {
  const g = createWorkerGesture();
  expect(sampleWorkerGesture('rest', 1.7, g).breath).toBeCloseTo(1, 6);
  expect(sampleWorkerGesture('rest', 5.1, g).breath).toBeCloseTo(0, 6);
  expect(sampleWorkerGesture('rest', 6.3, g).restReach).toBeCloseTo(0.075, 6);
  expect(sampleWorkerGesture('rest', 23, g).restReach).toBeCloseTo(-0.055, 6);
  for (const t of [0, 2, 11, 15, 19, 27, 30, 31.7])
    expect(sampleWorkerGesture('rest', t, g).restReach).toBe(0);
  for (const kind of ['idle', 'briefing', 'bake', 'repair'] as const)
    expect(sampleWorkerGesture(kind, 6.3, g).restReach).toBe(0);
});

it.each(['masculine', 'feminine'])(
  '%s breathes above the seat with fixed hips and feet and exact pose restore',
  (body) => {
    const gltf = bodies.get(body)!,
      scene = clone(gltf.scene),
      mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(gltf.animations.find((clip) => clip.name === 'worker-break')!).play();
    mixer.update(0);
    scene.updateMatrixWorld(true);
    const bones: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones.push(o);
    });
    const original = bones.map((o) => [
      ...o.position.toArray(),
      ...o.quaternion.toArray(),
      ...o.scale.toArray(),
    ]);
    const pose = createSeatedWorkerPose(scene),
      g = createWorkerGesture();
    const position = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    pose.apply();
    const anchors = ['Hips', 'FootL', 'FootR'].map(position);
    pose.restore();
    let min = Infinity,
      max = -Infinity;
    for (const t of [0, 1.7, 5.1, 6.3, 15, 23, 30]) {
      sampleWorkerGesture('rest', t, g);
      pose.apply(0, g);
      ['Hips', 'FootL', 'FootR'].forEach((name, i) =>
        expect(position(name).distanceTo(anchors[i])).toBeLessThan(1e-7)
      );
      const depth = scene.getObjectByName('Abdomen')!.scale.z;
      min = Math.min(min, depth);
      max = Math.max(max, depth);
      pose.restore();
      expect(
        bones.map((o) => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()])
      ).toEqual(original);
    }
    expect(max / min).toBeGreaterThan(1.01);
    expect(max / min).toBeLessThan(1.013);
  }
);

it.each(['masculine', 'feminine'] as const)(
  '%s real eye surfaces stay clear of every sculpted civilian front cut',
  (body) => {
    const scene = clone(bodies.get(body)!.scene);
    const blink = createWorkerEyeBlink(scene, body);
    try {
      expect(blink.surfaces).toHaveLength(2);
      const eyeTop = Math.max(
        ...blink.surfaces.map(
          (s) => s.centre[1] + s.halfHeight * Math.abs(s.up[1]) + s.halfWidth * Math.abs(s.right[1])
        )
      );
      for (const [style, g] of Object.entries(WORKER_HAIR_GEOMETRIES)) {
        if (!g) continue;
        const p = g.getAttribute('position');
        let nearest = Infinity;
        for (let i = 0; i < p.count; i++)
          if (Math.abs(p.getX(i)) < 0.073 && p.getZ(i) > 0.07)
            nearest = Math.min(nearest, p.getY(i));
        expect(nearest - eyeTop, `${body}/${style} front-cut clearance`).toBeGreaterThan(0.008);
      }
    } finally {
      blink.dispose();
    }
  }
);

it.each(['masculine', 'feminine'] as const)(
  '%s actual open skull is covered from both temple and oblique views by every civilian cut',
  (body) => {
    const asset = bodies.get(body)!,
      scene = clone(asset.scene);
    const head = scene.getObjectByName('Head')!;
    const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
    const donors: THREE.SkinnedMesh[] = [],
      skin: THREE.Mesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        !m.isSkinnedMesh ||
        !m.parent?.name.includes('Worker_Head') ||
        Array.isArray(m.material) ||
        m.material.name !== 'Skin'
      )
        return;
      donors.push(m);
      skin.push(new THREE.Mesh(m.geometry.clone(), material));
    });
    const mixer = new THREE.AnimationMixer(scene),
      point = new THREE.Vector3(),
      inverse = new THREE.Matrix4();
    const double = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const samples: Array<[string, number]> = [
      ['loaded', 0],
      ...['worker-idle', 'worker-walk', 'worker-break', 'worker-inspect'].flatMap((name) =>
        [0.2, 0.7].map((t) => [name, t] as [string, number])
      ),
    ];
    try {
      expect(skin).toHaveLength(1);
      for (const [clip, phase] of samples) {
        if (clip !== 'loaded') {
          mixer.stopAllAction();
          const animation = asset.animations.find((a) => a.name === clip)!;
          mixer.clipAction(animation).reset().play();
          mixer.setTime(animation.duration * phase);
        }
        scene.updateMatrixWorld(true);
        inverse.copy(head.matrixWorld).invert();
        donors.forEach((donor, index) => {
          const geometry = skin[index].geometry,
            p = geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            // Raw exported positions omit up to8cm of actual skin deformation.
            // Working if coverage compares the rendered skin with the Head-mounted hair.
            donor.getVertexPosition(i, point).applyMatrix4(donor.matrixWorld).applyMatrix4(inverse);
            p.setXYZ(i, point.x, point.y, point.z);
          }
          geometry.computeBoundingBox();
          geometry.computeBoundingSphere();
        });
        const control = new THREE.Mesh(skin[0].geometry, double);
        expect(
          new THREE.Raycaster(
            new THREE.Vector3(0.3, 0.135, 0.01),
            new THREE.Vector3(-1, 0, 0)
          ).intersectObject(control),
          `${body}/${clip} actual skull opening`
        ).toHaveLength(0);
        for (const [style, g] of Object.entries(WORKER_HAIR_GEOMETRIES)) {
          if (!g) continue; // A bald complete-skull claim needs a separate skin repair.
          const hair = new THREE.Mesh(g, material);
          hair.scale.x = body === 'feminine' ? 0.92 : 1;
          hair.updateMatrixWorld(true);
          const assembled = [...skin, hair];
          for (const y of [0.125, 0.135, 0.145, 0.155, 0.165])
            for (const z of [-0.02, 0, 0.02, 0.04])
              for (const side of [-1, 1])
                for (const angle of [-0.35, 0, 0.35]) {
                  const slope = Math.tan(angle);
                  const ray = new THREE.Raycaster(
                    new THREE.Vector3(side * 0.3, y, z + side * 0.3 * slope),
                    new THREE.Vector3(-side, 0, -side * slope).normalize(),
                    0,
                    0.3 * Math.sqrt(1 + slope * slope)
                  );
                  expect(
                    ray.intersectObjects(assembled).length,
                    `${body}/${style}/${clip} near skull y${y},z${z},side${side},angle${angle}`
                  ).toBeGreaterThan(0);
                }
        }
      }
    } finally {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      for (const mesh of skin) mesh.geometry.dispose();
      material.dispose();
      double.dispose();
    }
  }
);

it.each(['masculine', 'feminine'] as const)(
  '%s bare civilian skull has a near-side surface above and behind both ears',
  (body) => {
    const scene = clone(bodies.get(body)!.scene);
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!;
    let skin!: THREE.SkinnedMesh;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        m.isSkinnedMesh &&
        m.parent?.name.includes('Worker_Head') &&
        !Array.isArray(m.material) &&
        m.material.name === 'Skin'
      )
        skin = m;
    });
    let donor!: THREE.SkinnedMesh;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (
        m.isSkinnedMesh &&
        m.parent?.name.includes('Worker_Head') &&
        !Array.isArray(m.material) &&
        ['Eyebrows', 'DarkBrown'].includes(m.material.name)
      )
        donor = m;
    });
    const closed = createWorkerHeadClosure(skin, donor, head)!;
    expect(closed).toBeTruthy();
    skin.geometry = closed;
    const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
    skin.material = material;
    try {
      for (const side of [-1, 1]) {
        const origin = new THREE.Vector3(side * 0.3, 0.135, 0.01).applyMatrix4(head.matrixWorld);
        const centre = new THREE.Vector3(0, 0.135, 0.01).applyMatrix4(head.matrixWorld);
        const ray = new THREE.Raycaster(
          origin,
          centre.clone().sub(origin).normalize(),
          0,
          origin.distanceTo(centre)
        );
        expect(ray.intersectObject(skin).length, `${body} bare near-side skull`).toBeGreaterThan(0);
      }
    } finally {
      closed.dispose();
      material.dispose();
    }
  }
);

it.each(['masculine', 'feminine'] as const)(
  '%s complementary skin cap preserves the finished face prefix and exact animated rim',
  (body) => {
    const asset = bodies.get(body)!,
      scene = clone(asset.scene);
    scene.position.set(2, 0.3, -5);
    scene.rotation.y = 0.8;
    scene.scale.set(0.96, 1.05, 0.96);
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!;
    let skin!: THREE.SkinnedMesh, donor!: THREE.SkinnedMesh;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.parent?.name.includes('Worker_Head') || Array.isArray(m.material))
        return;
      if (m.material.name === 'Skin') skin = m;
      if (['Eyebrows', 'DarkBrown'].includes(m.material.name)) donor = m;
    });
    const source = skin.geometry,
      donorSource = donor.geometry;
    const sourceArrays = Object.fromEntries(
      Object.entries(source.attributes).map(([k, a]) => [k, a.array.slice()])
    );
    const donorArrays = Object.fromEntries(
      Object.entries(donorSource.attributes).map(([k, a]) => [k, a.array.slice()])
    );
    const colours = createWorkerFaceColours(skin, head, body)!;
    const finished = softenWorkerFaceNormals(source)!;
    finished.setAttribute('color', colours);
    skin.geometry = finished;
    const closed = createWorkerHeadClosure(skin, donor, head)!;
    expect(closed).toBeTruthy();
    const meta = closed.userData.workerScalpClosure as {
      triangles: number;
      sourceVertices: number;
      seam: [number, number][];
    };
    expect(meta.triangles).toBe(body === 'masculine' ? 140 : 178);
    expect(closed.index!.count).toBe(finished.index!.count + meta.triangles * 3);
    expectSameArray(closed.index!.array.slice(0, finished.index!.count), finished.index!.array);
    for (const [name, a] of Object.entries(finished.attributes)) {
      const b = closed.attributes[name];
      expect(b.array.constructor).toBe(a.array.constructor);
      expect(b.normalized).toBe(a.normalized);
      expect(b.itemSize).toBe(a.itemSize);
      expect((b as THREE.BufferAttribute).gpuType).toBe(
        (a as THREE.BufferAttribute).gpuType ?? THREE.FloatType
      );
      for (let i = 0; i < a.count; i++)
        for (let c = 0; c < a.itemSize; c++)
          expect(b.getComponent(i, c)).toBe(a.getComponent(i, c));
    }
    const boundary = (geometry: THREE.BufferGeometry) => {
      const previous = skin.geometry;
      skin.geometry = geometry;
      try {
        const keys: string[] = [],
          point = new THREE.Vector3(),
          inverse = head.matrixWorld.clone().invert();
        for (let i = 0; i < geometry.attributes.position.count; i++) {
          skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld).applyMatrix4(inverse);
          keys.push(
            point
              .toArray()
              .map((v) => Math.round(v * 1e6))
              .join(',')
          );
        }
        const edges = new Map<string, number>();
        for (let i = 0; i < geometry.index!.count; i += 3)
          for (let c = 0; c < 3; c++) {
            const edge = [
              keys[geometry.index!.getX(i + c)],
              keys[geometry.index!.getX(i + ((c + 1) % 3))],
            ]
              .sort()
              .join('|');
            edges.set(edge, (edges.get(edge) ?? 0) + 1);
          }
        expect([...edges.values()].every((n) => n <= 2)).toBe(true);
        return [...edges.values()].filter((n) => n === 1).length;
      } finally {
        skin.geometry = previous;
      }
    };
    expect(boundary(closed)).toBe(boundary(finished) - (body === 'masculine' ? 28 : 34));
    for (let i = meta.sourceVertices; i < closed.attributes.position.count; i++) {
      const normal = new THREE.Vector3().fromBufferAttribute(closed.attributes.normal, i);
      expect(normal.length()).toBeCloseTo(1, 4);
    }
    skin.geometry = closed;
    const mixer = new THREE.AnimationMixer(scene),
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
    skin.material = material;
    try {
      for (const clip of asset.animations)
        for (const phase of [0, 0.23, 0.71]) {
          mixer.stopAllAction();
          mixer.clipAction(clip).reset().play();
          mixer.setTime(clip.duration * phase);
          scene.updateMatrixWorld(true);
          skin.computeBoundingSphere();
          for (const [added, original] of meta.seam) {
            skin.getVertexPosition(added, a);
            skin.getVertexPosition(original, b);
            expect(a.distanceTo(b), `${body}/${clip.name} snapped rim`).toBe(0);
          }
          const inverse = head.matrixWorld.clone().invert();
          let top = -Infinity;
          for (let i = meta.sourceVertices; i < closed.attributes.position.count; i++)
            top = Math.max(
              top,
              skin.getVertexPosition(i, a).applyMatrix4(skin.matrixWorld).applyMatrix4(inverse).y
            );
          expect(top).toBeCloseTo(0.203, 5);
          for (const y of [0.115, 0.135, 0.155, 0.185])
            for (const z of [-0.04, 0, 0.04])
              for (const side of [-1, 1]) {
                const origin = new THREE.Vector3(side * 0.3, y, z).applyMatrix4(head.matrixWorld);
                const centre = new THREE.Vector3(0, y, z).applyMatrix4(head.matrixWorld);
                expect(
                  new THREE.Raycaster(
                    origin,
                    centre.clone().sub(origin).normalize(),
                    0,
                    origin.distanceTo(centre)
                  ).intersectObject(skin).length,
                  `${body}/${clip.name} bare near-side y${y},z${z}`
                ).toBeGreaterThan(0);
              }
        }
      for (const [name, a] of Object.entries(source.attributes))
        expectSameArray(a.array, sourceArrays[name]);
      for (const [name, a] of Object.entries(donorSource.attributes))
        expectSameArray(a.array, donorArrays[name]);
    } finally {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      closed.dispose();
      finished.dispose();
      material.dispose();
    }
  }
);

it.each(['masculine', 'feminine'] as const)(
  '%s rejects incompatible scalp donors without changing either borrowed geometry',
  (body) => {
    const scene = clone(bodies.get(body)!.scene);
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!;
    const meshes: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh && m.parent?.name.includes('Worker_Head')) meshes.push(m);
    });
    const skin = meshes.find((m) => (m.material as THREE.Material).name === 'Skin')!;
    const donor = meshes.find((m) =>
      ['Eyebrows', 'DarkBrown'].includes((m.material as THREE.Material).name)
    )!;
    const source = skin.geometry,
      original = donor.geometry;
    donor.bindMatrix.elements[12] += 0.01;
    expect(createWorkerHeadClosure(skin, donor, head)).toBeNull();
    donor.bindMatrix.elements[12] -= 0.01;
    const bad = original.clone();
    donor.geometry = bad;
    bad.deleteAttribute('normal');
    expect(createWorkerHeadClosure(skin, donor, head)).toBeNull();
    expect(skin.geometry).toBe(source);
    expect(original.hasAttribute('normal')).toBe(true);
    bad.dispose();
  }
);

it.each(['masculine', 'feminine'] as const)(
  '%s keeps every existing cut outside the restored crown instead of masking a missing skull',
  (body) => {
    const scene = clone(bodies.get(body)!.scene);
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!,
      inverse = head.matrixWorld.clone().invert();
    let skin!: THREE.SkinnedMesh, donor!: THREE.SkinnedMesh;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.parent?.name.includes('Worker_Head') || Array.isArray(m.material))
        return;
      if (m.material.name === 'Skin') skin = m;
      if (['Eyebrows', 'DarkBrown'].includes(m.material.name)) donor = m;
    });
    const originalCount = skin.geometry.index!.count,
      closed = createWorkerHeadClosure(skin, donor, head)!;
    skin.geometry = closed;
    const points: THREE.Vector3[] = [];
    for (let i = originalCount; i < closed.index!.count; i += 3) {
      const corners = [0, 1, 2].map((c) =>
        skin
          .getVertexPosition(closed.index!.getX(i + c), new THREE.Vector3())
          .applyMatrix4(skin.matrixWorld)
          .applyMatrix4(inverse)
      );
      for (const p of [
        ...corners,
        corners[0]
          .clone()
          .add(corners[1])
          .add(corners[2])
          .multiplyScalar(1 / 3),
      ])
        if (p.y > 0.178 && !points.some((q) => q.distanceTo(p) < 1e-6)) points.push(p);
    }
    const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide }),
      centre = new THREE.Vector3(0, 0.09, 0.01);
    try {
      expect(points.length).toBeGreaterThan(20);
      for (const style of ['short', 'medium', 'curly', 'ponytail'] as const) {
        const mesh = new THREE.Mesh(WORKER_HAIR_GEOMETRIES[style], material),
          mins: number[] = [];
        for (const scale of [1, WORKER_HAIR_FIT[body][style]]) {
          mesh.scale.set(scale * (body === 'feminine' ? 0.92 : 1), scale, scale);
          mesh.position.y = scale === 1 ? 0 : WORKER_HAIR_FIT.offsetY;
          mesh.updateMatrixWorld(true);
          let min = Infinity;
          for (const p of points) {
            const direction = p.clone().sub(centre).normalize(),
              origin = centre.clone().addScaledVector(direction, 0.45);
            const hit = new THREE.Raycaster(origin, direction.negate(), 0, 0.45).intersectObject(
              mesh
            )[0];
            expect(hit, `${body}/${style} crown coverage`).toBeDefined();
            min = Math.min(min, origin.distanceTo(p) - hit.distance);
          }
          mins.push(min);
        }
        expect(mins[0], `${body}/${style} former undersized fit reproduces`).toBeLessThan(-0.015);
        expect(mins[1], `${body}/${style} fitted crown clearance`).toBeGreaterThan(0.002);
      }
    } finally {
      closed.dispose();
      material.dispose();
    }
  }
);

it.each([
  'mill-operator-west',
  'mill-operator-east',
  'mill-engineer',
  'mill-packer',
  'mill-quality',
])(
  '%s keeps original and fitted boots out of the real raised pads during work and gait turns',
  (id) => {
    const person = COMMUNITY_ROSTER.find((p) => p.id === id)!;
    const appearance = getWorkerAppearance(person.role, '', person.id);
    const asset = bodies.get(appearance.bodyType)!;
    const model = clone(asset.scene),
      root = new THREE.Group(),
      wrapper = new THREE.Group();
    root.position.fromArray(person.stops[0].position);
    wrapper.scale.set(appearance.bodyScale, appearance.heightScale, appearance.bodyScale);
    wrapper.add(model);
    root.add(wrapper);
    const feet: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh && m.parent?.name === 'Worker_Feet') feet.push(m);
    });
    expect(feet.length).toBeGreaterThan(0);
    const original = feet.map((m) => m.geometry);
    const pads = buildProcessPads();
    const mixer = new THREE.AnimationMixer(model);
    const controller = createSeatedWorkerPose(model, appearance.heightScale, appearance.bodyScale);
    const point = new THREE.Vector3();
    const owned: THREE.BufferGeometry[] = [];
    try {
      for (const variant of ['original', 'fitted']) {
        if (variant === 'fitted')
          for (const mesh of feet) {
            const upper = appearance.bodyType === 'masculine' ? 'Grey' : 'Black';
            if ((mesh.material as THREE.Material).name !== upper) continue;
            const geometry = createWorkerFootwear(
              mesh,
              appearance.bodyType === 'masculine' ? 'boot' : 'shoe'
            );
            expect(geometry).not.toBeNull();
            mesh.geometry = geometry!;
            owned.push(geometry!);
          }
        if (variant === 'fitted') expect(owned).toHaveLength(1);
        let buried = 0,
          nonfinite = 0,
          measured = 0;
        const dutyClip =
          asset.animations.find((clip) => clip.name === `worker-${appearance.workAction}`)?.name ??
          'worker-inspect';
        for (const name of [dutyClip, 'worker-walk']) {
          mixer.stopAllAction();
          const clip = asset.animations.find((c) => c.name === name)!;
          mixer.clipAction(clip).play();
          for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
            for (const fraction of [0, 0.25, 0.5, 0.75]) {
              controller.restore();
              mixer.setTime(clip.duration * fraction);
              root.rotation.y = yaw;
              if (name === dutyClip)
                controller.applyDuty(
                  appearance.workAction,
                  sampleWorkerGesture(
                    appearance.workAction,
                    clip.duration * fraction,
                    createWorkerGesture()
                  ),
                  1
                );
              root.updateMatrixWorld(true);
              for (const mesh of feet) {
                mesh.skeleton.update();
                for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
                  mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
                  measured++;
                  if (![point.x, point.y, point.z].every(Number.isFinite)) nonfinite++;
                  for (const pad of pads)
                    if (
                      Math.abs(point.x - pad.position[0]) <= pad.scale[0] / 2 &&
                      Math.abs(point.z - pad.position[2]) <= pad.scale[2] / 2 &&
                      // They stand on it now, and the bare walking clip dips up to 13 mm into any
                      // floor; the planned steps take that out in the game (C2).
                      point.y < pad.position[1] + pad.scale[1] / 2 - 0.015
                    )
                      buried++;
                }
              }
            }
        }
        expect(measured).toBeGreaterThan(1000);
        expect(nonfinite).toBe(0);
        expect(buried, variant + ' boot vertices below a real pad').toBe(0);
      }
    } finally {
      controller.restore();
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      feet.forEach((m, i) => {
        m.geometry = original[i];
      });
      owned.forEach((g) => g.dispose());
    }
  }
);

describe('canal flights with the delivered skeletons', () => {
  for (const body of ['masculine', 'feminine']) {
    it(`${body} plants every tread on both banks, even when seeking down the flight`, () => {
      const asset = bodies.get(body)!,
        scene = clone(asset.scene),
        actor = new THREE.Group();
      const { heightScale: h, bodyScale: w } = getWorkerAppearance(
        'Engineer',
        '',
        body === 'masculine' ? 'mill-west-round' : 'mill-west-relief'
      );
      actor.add(scene);
      actor.scale.set(w, h, w);
      actor.updateMatrixWorld(true);
      const neutral = asset.animations.find((c) => c.name === 'worker-break')!;
      const pose = createSeatedWorkerPose(scene, h, w, neutral);
      const mixer = new THREE.AnimationMixer(scene);
      const walk = asset.animations.find((c) => c.name === 'worker-walk')!;
      mixer.clipAction(walk).play();
      const boots: THREE.SkinnedMesh[] = [];
      scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (m.isSkinnedMesh && m.parent?.name.includes('Worker_Feet')) boots.push(m);
      });
      expect(boots.length).toBeGreaterThan(0);
      const b = CANAL_FOOTBRIDGE_ACCESS,
        p = new THREE.Vector3();
      let maxSlip = 0,
        lowest = Infinity,
        highest = -Infinity;
      for (const bank of [-1, 1])
        for (const dir of [-1, 1]) {
          const edge = bank < 0 ? b.minX : b.maxX;
          const mark = new THREE.Vector3();
          for (let j = 0; j < 8 * b.steps; j++) {
            const r = dir === bank ? b.steps - (j + 0.5) / 8 : (j + 0.5) / 8;
            const x = edge + bank * (b.steps - r) * b.going;
            actor.position.set(x, THREE.MathUtils.lerp(-0.02, b.deckY, r / b.steps), b.z);
            actor.rotation.y = (dir * Math.PI) / 2;
            mixer.setTime((walk.duration * ((j * 17) % 41)) / 41);
            actor.updateMatrixWorld(true);
            const foot = scene.getObjectByName(Math.floor(r) % 2 ? 'FootR' : 'FootL')!;
            expect(pose.stairPosition()).toBeCloseTo(x, 9);
            expect(pose.applyGroundContact(x)).toBe(true);
            actor.updateMatrixWorld(true);
            if (j % 8 === 0) foot.getWorldPosition(mark);
            else maxSlip = Math.max(maxSlip, foot.getWorldPosition(p).distanceTo(mark));
            let sole = Infinity;
            for (const m of boots)
              for (let k = 0; k < m.geometry.attributes.position.count; k++) {
                m.getVertexPosition(k, p).applyMatrix4(m.matrixWorld);
                sole = Math.min(sole, p.y - (canalBridgeWalkingHeight(p.x, p.z) ?? -0.02));
              }
            lowest = Math.min(lowest, sole);
            highest = Math.max(highest, sole);
            pose.restore();
          }
        }
      expect(lowest).toBeGreaterThan(-0.0005);
      expect(highest).toBeLessThan(0.004);
      expect(maxSlip).toBeLessThan(0.0001);
      actor.position.set((b.minX + b.maxX) / 2, b.deckY, b.z);
      actor.updateMatrixWorld(true);
      expect(pose.stairPosition()).toBeUndefined();
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    });
    it(`${body} breathes through the chest and gives its exact pose back`, () => {
      const scene = clone(bodies.get(body)!.scene),
        pose = createSeatedWorkerPose(scene),
        chest = scene.getObjectByName('Chest')!;
      const initial = chest.quaternion.clone(),
        gesture = createWorkerGesture();
      gesture.breath = 1;
      pose.applyIdle(gesture);
      expect(
        chest.quaternion.clone().normalize().angleTo(initial.clone().normalize())
      ).toBeGreaterThan(0.01);
      pose.restore();
      expect(chest.quaternion.toArray()).toEqual(initial.toArray());
    });
  }
});

it('plants both oblique Route 42 crossings clear of the screen post, on and off the bus', () => {
  const post = MILL_GATE_SOLIDS.find((s) => s.id === 'bus-shelter-post--1-1')!;
  const point = new THREE.Vector3();
  for (const [id, start, leg] of [
    ['bus-arriving', 7.16, 'alight'],
    ['bus-arriving', 11.52, 'board'],
    ['bus-departing', 11.16, 'alight'],
    ['bus-departing', 15.52, 'board'],
  ] as const) {
    const person = COMMUNITY_ROSTER.find((p) => p.id === id)!;
    const duration = communityPassengerWalkHours(id, leg);
    const { heightScale: h, bodyScale: w, bodyType } = getWorkerAppearance(person.role, '', id);
    const asset = bodies.get(bodyType)!,
      scene = clone(asset.scene),
      actor = new THREE.Group();
    actor.add(scene);
    actor.scale.set(w, h, w);
    actor.updateMatrixWorld(true);
    const pose = createSeatedWorkerPose(
      scene,
      h,
      w,
      asset.animations.find((c) => c.name === 'worker-break'),
      'none',
      true
    );
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(asset.animations.find((c) => c.name === 'worker-walk')!).play();
    const meshes: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) meshes.push(m);
    });
    let contacts = 0,
      gap = Infinity,
      lowest = Infinity,
      highest = -Infinity;
    for (let i = 0; i < 60; i++) {
      const walk = sampleCommunityPerson(person, start + (duration * i) / 60);
      const [x, , z] = walk.position;
      if (Math.abs(shelterStepMetres(x, z)) > 0.37) continue;
      mixer.setTime(i / 60);
      actor.position.set(...walk.position);
      actor.rotation.y = walk.rotation;
      actor.updateMatrixWorld(true);
      expect(pose.applyGroundContact(pose.stairPosition())).toBe(true);
      actor.updateMatrixWorld(true);
      let bottom = Infinity;
      for (const m of meshes) {
        const boot = m.parent?.name.includes('Worker_Feet');
        for (let k = 0; k < m.geometry.attributes.position.count; k++) {
          m.getVertexPosition(k, point).applyMatrix4(m.matrixWorld);
          if (point.y >= post.minY && point.y <= post.maxY)
            gap = Math.min(
              gap,
              Math.max(
                post.minX - point.x,
                point.x - post.maxX,
                post.minZ - point.z,
                point.z - post.maxZ
              )
            );
          if (boot)
            bottom = Math.min(bottom, point.y - sampleWalkingGroundHeight(point.x, point.z, 128));
        }
      }
      contacts++;
      lowest = Math.min(lowest, bottom);
      highest = Math.max(highest, bottom);
      pose.restore();
    }
    expect(contacts).toBeGreaterThan(7);
    expect(lowest).toBeGreaterThan(-0.001);
    expect(highest).toBeLessThan(0.006);
    expect(gap).toBeGreaterThan(0.015);
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
});

describe('ordinary level-ground sole contact', () => {
  for (const body of ['masculine', 'feminine'])
    for (const height of [0.95, 1.08])
      it(`${body}/${height} clears real soles without moving the actor or upper body`, () => {
        const asset = bodies.get(body)!,
          scene = clone(asset.scene),
          actor = new THREE.Group();
        actor.position.set(8, 0.3, -6);
        actor.rotation.y = 0.8;
        actor.scale.set(height === 0.95 ? 0.96 : 1.06, height, 1.02);
        actor.add(scene);
        actor.updateMatrixWorld(true);
        const feet: THREE.SkinnedMesh[] = [],
          objects: THREE.Object3D[] = [];
        scene.traverse((o) => {
          objects.push(o);
          const mesh = o as THREE.SkinnedMesh;
          if (!mesh.isSkinnedMesh || !mesh.parent?.name.includes('Worker_Feet')) return;
          feet.push(mesh);
          if (
            (body === 'masculine' && mesh.material.name === 'Grey') ||
            (body === 'feminine' && mesh.material.name === 'Black')
          )
            mesh.geometry = createWorkerFootwear(mesh, body === 'masculine' ? 'boot' : 'shoe')!;
        });
        const pose = createSeatedWorkerPose(scene, height),
          mixer = new THREE.AnimationMixer(scene);
        const walk = mixer
            .clipAction(asset.animations.find((c) => c.name === 'worker-walk')!)
            .play(),
          run = mixer.clipAction(asset.animations.find((c) => c.name === 'worker-run')!).play(),
          duty = mixer
            .clipAction(asset.animations.find((c) => c.name === 'worker-inspect')!)
            .play();
        const state = () =>
          objects.flatMap((o) => [
            ...o.position.toArray(),
            ...o.quaternion.toArray(),
            ...o.scale.toArray(),
          ]);
        const upper = () =>
          objects
            .filter((o) => !/^(UpperLeg|LowerLeg|Foot)[LR]$/.test(o.name))
            .flatMap((o) => [
              ...o.position.toArray(),
              ...o.quaternion.toArray(),
              ...o.scale.toArray(),
            ]);
        const ankle = (name: string) =>
          actor.worldToLocal(scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()));
        for (const mix of [0, 0.2, 0.5, 0.8, 1, -1]) {
          walk.setEffectiveWeight(mix < 0 ? 0 : 1 - mix);
          duty.setEffectiveWeight(mix < 0 ? 0 : mix);
          run.setEffectiveWeight(mix < 0 ? 1 : 0);
          for (let step = 0; step < 24; step++) {
            pose.restore();
            mixer.setTime((walk.getClip().duration * step) / 24);
            actor.updateMatrixWorld(true);
            const source = state();
            if (mix > 0 && mix < 1) pose.closeDutyTransition(mix);
            const unchanged = upper(),
              points = ['FootL', 'FootR'].map(ankle),
              rotations = ['FootL', 'FootR'].map((n) =>
                scene.getObjectByName(n)!.getWorldQuaternion(new THREE.Quaternion())
              );
            expect(pose.applyGroundContact()).toBe(true);
            actor.updateMatrixWorld(true);
            expect(upper()).toEqual(unchanged);
            for (let side = 0; side < 2; side++) {
              const name = ['FootL', 'FootR'][side],
                next = ankle(name);
              expect(next.x).toBeCloseTo(points[side].x, 6);
              expect(next.z).toBeCloseTo(points[side].z, 6);
              expect(next.y - points[side].y).toBeGreaterThan(-1e-6);
              expect(next.y - points[side].y).toBeLessThan(0.035);
              expect(
                scene
                  .getObjectByName(name)!
                  .getWorldQuaternion(new THREE.Quaternion())
                  .normalize()
                  .angleTo(rotations[side].clone().normalize())
              ).toBeLessThan(1e-6);
            }
            for (const mesh of feet) {
              mesh.skeleton.update();
              const point = new THREE.Vector3();
              let min = Infinity;
              for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
                mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
                min = Math.min(min, point.y - actor.position.y);
              }
              expect(min, `${body}/${height}/${mix}/${step}/${mesh.material.name}`).toBeGreaterThan(
                -0.0005
              );
            }
            const corrected = state();
            expect(pose.applyGroundContact()).toBe(true);
            expect(state()).toEqual(corrected);
            pose.restore();
            expect(state()).toEqual(source);
          }
        }
        mixer.stopAllAction();
        mixer.uncacheRoot(scene);
        for (const mesh of feet) if (mesh.geometry.userData.workerFootwear) mesh.geometry.dispose();
      });
});

it.each([-1, 1] as const)(
  'gallery shift briefing: wing %s offers the report, the other takes the keys',
  (lead) => {
    const at = (wing: number, minute: number, age = 0) =>
      sampleConsoleGesture(1, wing, createWorkerGesture(), {
        state: 'ordinary',
        age,
        handoverLead: lead,
        handoverMinute: minute,
      });
    expect(at(lead, 1)).toEqual(at(lead, 1, 200));
    expect(at(lead, 1).holdY).toBe(1);
    expect(at(-lead, 1).holdY).toBe(0);
    expect(at(-lead, 1.24).lookPitch).toBeGreaterThan(0.15);
    expect(at(lead, 2.2).lookYaw).toBeCloseTo(-at(-lead, 2.2).lookYaw);
    expect(at(-lead, 3.3).holdY).toBe(1);
    expect(at(lead, 4.45).workStroke).toBe(0);
    expect(at(-lead, 4.45).workStroke).toBe(1);
    expect(at(lead, 5)).toEqual(sampleConsoleGesture(1, lead, createWorkerGesture()));
    for (const state of ['ordinary', 'stop', 'waiting'] as const) {
      const cue = { state, reporter: lead, age: 2.2 };
      expect(
        sampleConsoleGesture(1, lead, createWorkerGesture(), {
          ...cue,
          handoverMinute: 1,
          handoverLead: lead,
        })
      ).toEqual(sampleConsoleGesture(1, lead, createWorkerGesture(), cue));
    }
    const gltf = bodies.get(lead > 0 ? 'feminine' : 'masculine')!;
    const { heightScale: h, bodyScale: w } = getWorkerAppearance('Operator', '', 'gallery-' + lead);
    const scene = clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.scale.set(w, h, w);
    wrapper.add(scene);
    const clip = gltf.animations.find((c) => c.name === 'worker-break')!;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    const pose = createSeatedWorkerPose(scene, h, w, clip);
    const pos = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const side = lead > 0 ? 'R' : 'L';
    for (let i = 0; i <= 50; i++) {
      const gesture = at(lead, i / 10);
      mixer.update(1 / 24);
      wrapper.updateMatrixWorld(true);
      pose.apply(0, gesture);
      pose.applyConsole(1, lead, gesture);
      const palm = pos('Middle1' + side);
      expect(palm.y).toBeGreaterThan(0.89);
      if (i === 10) {
        expect(palm.y).toBeGreaterThan(1.05);
        expect(-lead * palm.x).toBeGreaterThan(0.26);
        expect(
          new THREE.Vector3(0, 0, -1).transformDirection(
            scene.getObjectByName('Wrist' + side)!.matrixWorld
          ).y
        ).toBeGreaterThan(0.35);
      }
      expect(pos('Foot' + side).y).toBeCloseTo(0.03, 4);
      pose.restore();
    }
  }
);

it.each([-1, 1] as const)(
  'gallery incident: wing %s points once and its colleague follows',
  (reporter) => {
    const at = (wing: number, age: number, state: 'ordinary' | 'stop' | 'waiting' = 'ordinary') =>
      sampleConsoleGesture(1, wing, createWorkerGesture(), { state, age, reporter });
    expect(at(reporter, 1).lookYaw * reporter).toBeLessThan(-0.7);
    expect(at(-reporter, 1.6).lookYaw * reporter).toBeGreaterThan(0.7);
    expect(at(-reporter, 2.5).lookPitch).toBeGreaterThan(0.17);
    expect(at(-reporter, 2.5).point).toBe(0);
    expect(at(-reporter, 4.5).lookPitch).toBeLessThan(-0.2);
    expect(at(reporter, 4.5).lookPitch).toBeGreaterThan(0.2);
    expect(at(reporter, 2.2, 'stop').point).toBe(0);
    expect(at(reporter, 2.2, 'waiting').point).toBe(0);
    expect(at(reporter, 14.2)).toEqual(sampleConsoleGesture(1, reporter, createWorkerGesture()));

    const body = reporter > 0 ? 'feminine' : 'masculine';
    const { heightScale: h, bodyScale: w } = getWorkerAppearance(
      'Operator',
      '',
      'gallery-' + reporter
    );
    const gltf = bodies.get(body)!;
    const scene = clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.scale.set(w, h, w);
    wrapper.add(scene);
    const mixer = new THREE.AnimationMixer(scene);
    const clip = gltf.animations.find((c) => c.name === 'worker-break')!;
    mixer.clipAction(clip).play();
    const pose = createSeatedWorkerPose(scene, h, w, clip);
    const pos = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    for (const age of [0.8, 1.55, 2.2, 3.1, 4.5]) {
      mixer.update(1 / 24);
      wrapper.updateMatrixWorld(true);
      const gesture = at(reporter, age);
      pose.apply(0, gesture);
      pose.applyConsole(1, reporter, gesture);
      const tip = pos('Index2R');
      expect(tip.z).toBeLessThan(0.7);
      expect(tip.y).toBeGreaterThan(age === 2.2 ? 1.1 : 0.88);
      expect(pos('Middle1L').y).toBeLessThan(0.99);
      expect(pos('FootR').y).toBeCloseTo(0.03, 4);
      pose.restore();
    }
  }
);

it('gallery check: look up before the last keystroke, look down before resuming', () => {
  const at = (seconds: number) => sampleConsoleGesture(seconds, 1, createWorkerGesture());
  expect(at(1.56).lookPitch).toBeLessThan(0);
  expect(at(1.56).workStroke).toBeGreaterThan(0.5);
  expect(at(1.92).workStroke).toBe(0);
  expect(at(2.29).lookPitch).toBeGreaterThan(0.25);
  expect(at(2.29).workStroke).toBe(0);
  expect(at(2.51).workStroke).toBe(1);
});

it('gallery stop: Levels leads, Packing answers once and keeps watch until restart', () => {
  const at = (wing: number, age: number, state: 'ordinary' | 'stop' | 'waiting' = 'stop') =>
    sampleConsoleGesture(1, wing, createWorkerGesture(), { state, age });
  expect(at(1, 0.88).lookYaw).toBeLessThan(-0.6);
  expect(Math.abs(at(-1, 0.88).lookYaw)).toBeLessThan(0.1);
  expect(at(-1, 1.75).lookYaw).toBeGreaterThan(0.6);
  expect(at(-1, 1.75).lookPitch).toBeGreaterThan(0.16);
  expect(at(-1, 12.35).lookPitch).toBeLessThan(0);
  expect(at(-1, 4).lookYaw).toBeLessThan(-0.65);
  expect(at(1, 4).lookPitch).toBeGreaterThan(0);
  expect(at(1, 0, 'waiting').workStroke).toBe(0);
  expect(at(1, 0, 'ordinary').workStroke).toBe(1);
});

it.each([-1, 1])(
  'gallery keyboard %s: both hands key over the desk without losing the seat',
  (wing) => {
    const body = wing > 0 ? 'feminine' : 'masculine';
    const { heightScale: h, bodyScale: w } = getWorkerAppearance('Operator', '', 'gallery-' + wing);
    const gltf = bodies.get(body)!;
    const scene = clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.scale.set(w, h, w);
    wrapper.add(scene);
    const mixer = new THREE.AnimationMixer(scene);
    const clip = gltf.animations.find((c) => c.name === 'worker-break')!;
    mixer.clipAction(clip).play();
    const pose = createSeatedWorkerPose(scene, h, w, clip);
    const pos = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const paths = [new THREE.Box3(), new THREE.Box3()];
    for (let frame = 0; frame < 360; frame++) {
      mixer.update(1 / 24);
      wrapper.updateMatrixWorld(true);
      pose.apply();
      const seat = pos('Hips');
      pose.applyConsole(frame / 24, wing);
      expect(pos('Hips').distanceTo(seat)).toBeLessThan(0.00001);
      for (const [i, side] of ['L', 'R'].entries()) {
        paths[i].expandByPoint(pos('Middle1' + side).lerp(pos('Middle2' + side), 0.5));
        const wrist = scene.getObjectByName('Wrist' + side)!;
        expect(new THREE.Vector3(0, 0, -1).transformDirection(wrist.matrixWorld).y).toBeLessThan(
          -0.88
        );
      }
      pose.restore();
    }
    for (const path of paths) {
      expect(path.min.y).toBeGreaterThan(0.891);
      expect(path.max.y - path.min.y).toBeGreaterThan(0.02);
      expect(path.min.z).toBeGreaterThan(0.31);
      expect(path.max.z).toBeLessThan(0.515);
      expect(Math.max(Math.abs(path.min.x), Math.abs(path.max.x))).toBeLessThan(0.345);
    }
  }
);

it.each([
  [-1, 'ordinary'],
  [1, 'ordinary'],
  [-1, 'stop'],
  [1, 'stop'],
] as const)(
  'gallery wing %s (%s): full torso turns carry the headset without dragging the hands or boots',
  (wing, state) => {
    const body = wing > 0 ? 'feminine' : 'masculine';
    const { heightScale: h, bodyScale: w } = getWorkerAppearance('Operator', '', 'gallery-' + wing);
    const gltf = bodies.get(body)!;
    const scene = clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.scale.set(w, h, w);
    wrapper.add(scene);
    const mixer = new THREE.AnimationMixer(scene);
    const clip = gltf.animations.find((c) => c.name === 'worker-break')!;
    mixer.clipAction(clip).play();
    const pose = createSeatedWorkerPose(scene, h, w, clip);
    const pos = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const target = createWorkerGesture(),
      smooth = createWorkerGesture();
    const sweep = new THREE.Box3();
    for (let i = 0; i < 180; i++) {
      const t = i / 12;
      mixer.update(1 / 12);
      wrapper.updateMatrixWorld(true);
      sampleWorkerGesture('rest', t, target);
      sampleConsoleGesture(t, wing, target, { state, age: t });
      easeWorkerGesture(smooth, target, 1 / 12);
      pose.apply(0, smooth);
      pose.applyConsole(t, wing, smooth);
      const head = scene.getObjectByName('Head')!;
      sweep.expandByPoint(head.localToWorld(new THREE.Vector3(-wing * 0.039, 0.024, 0.152)));
      for (const side of ['L', 'R']) {
        const hand = pos('Middle1' + side).lerp(pos('Middle2' + side), 0.5);
        expect(hand.y).toBeGreaterThan(0.891);
        expect(hand.z).toBeGreaterThan(0.31);
        expect(hand.z).toBeLessThan(0.515);
        expect(pos('Foot' + side).y).toBeCloseTo(0.03, 4);
      }
      pose.restore();
    }
    expect(sweep.max.x - sweep.min.x).toBeGreaterThan(0.14);
  }
);
