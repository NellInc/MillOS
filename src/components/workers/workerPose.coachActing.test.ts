// @vitest-environment node
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { createCoachDrive, steerCoach } from '../scenery/CoachCabin';
import { getWorkerAppearance } from './workerTypes';
import {
  COACH_PHASE,
  createSeatedWorkerPose,
  createWorkerGesture,
  createWorkerHandPose,
  passengerGesture,
  sampleCoachDriverGesture,
  sampleWorkerGesture,
  WRAPPED_BAR,
} from './workerPose';

function reader(postTime: number, door = 0, sails = 0) {
  const g = createWorkerGesture();
  const t = postTime + COACH_PHASE.reader - COACH_PHASE.post;
  sampleWorkerGesture('rest', t, g);
  const smile = passengerGesture(g, { side: -1, door, sails, bend: 0, brake: 0 }, t);
  return { ...g, smile };
}

it('catches the raised letter before turning a shoulder and looks up without moving the album', () => {
  const before = reader(15.9),
    caught = reader(17.3),
    reply = reader(18.63);
  expect(before.lookYaw).toBeLessThan(0);
  expect(caught.lookYaw).toBeGreaterThan(0.5);
  expect(caught.lookPitch).toBeGreaterThan(0.1);
  expect(caught.twist).toBeGreaterThan(0.1);
  expect(reply.lookPitch).toBeLessThan(0);
  expect(reply.smile).toBeGreaterThan(0.45);
  for (const g of [caught, reply, reader(18.63, 1), reader(18.63, 0, 0.9)]) {
    expect([g.toolY, g.toolZ, g.toolPitch, g.holdY]).toEqual([
      before.toolY,
      before.toolZ,
      before.toolPitch,
      before.holdY,
    ]);
  }
  expect(reader(18.63, 1).lookYaw).toBeLessThan(0);
  expect(reader(18.63, 0, 0.9).lookYaw).toBeCloseTo(-0.78 * 0.9);
});

it('checks mirrors and instruments on the straight, yielding to steering and boarding', () => {
  const drive = createCoachDrive();
  const at = (time: number, bend = 0, door = 0) => {
    steerCoach(drive, bend, door);
    const g = createWorkerGesture();
    sampleWorkerGesture('rest', time, g);
    sampleCoachDriverGesture(g, drive, time);
    return g;
  };
  expect(at(1.9).lookYaw).toBeGreaterThan(0.35);
  expect(at(11.92).lookYaw).toBeLessThan(-0.4);
  expect(at(6.64).lookPitch).toBeGreaterThan(0.1);
  for (const time of [1.9, 6.64, 11.92]) {
    const turn = at(time, 1),
      boarding = at(time, 0, 1);
    expect(turn.lookYaw + turn.twist).toBeCloseTo(0.32, 8);
    expect(turn.sway).toBeLessThan(-0.04);
    expect(boarding.lookYaw + boarding.twist).toBeCloseTo(-0.61, 8);
    expect(boarding.lookPitch).toBeLessThan(0);
  }
  expect(at(1.9 + 18.7).lookYaw).toBeCloseTo(at(1.9).lookYaw, 8);
});

it('keeps the wheel in the roots of closed fingers through lock and mirror checks', async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() });
  const a = getWorkerAppearance('Passenger', '#163d4d', 'route-42-driver');
  const doc = await io.readBinary(
    new Uint8Array(readFileSync('public/models/worker/worker-' + a.bodyType + '.glb'))
  );
  for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
  const bytes = await io.writeBinary(doc);
  const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
  const group = new THREE.Group();
  group.scale.set(a.bodyScale, a.heightScale, a.bodyScale);
  group.add(scene);
  const clip = animations.find((c) => c.name === 'worker-break')!;
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  mixer.update(0);
  group.updateMatrixWorld(true);
  const hands = createWorkerHandPose(scene, animations, true);
  const seat = createSeatedWorkerPose(scene, a.heightScale, a.bodyScale, clip, 'none', true)!;
  const point = (bone: string) =>
    scene.getObjectByName(bone)!.getWorldPosition(new THREE.Vector3());
  const drive = createCoachDrive();
  for (let i = -10; i <= 10; i++) {
    steerCoach(drive, i / 10, i === 0 ? 1 : 0);
    const g = createWorkerGesture();
    const t = (i + 10) * 0.78;
    sampleWorkerGesture('rest', t, g);
    sampleCoachDriverGesture(g, drive, t);
    hands.apply(
      { activity: 'break', groundSpeed: 0, seated: true, enabled: true, phase: 0, drive },
      'none',
      g,
      1 / 30
    );
    seat.apply(0, g, 0.06);
    seat.applyDrive(drive, true);
    group.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      const angle = (side === 'L' ? 1 : -1) * 1.3 + drive.rimTurn;
      const rim = new THREE.Vector3(
        drive.radius * Math.sin(angle),
        drive.radius * Math.cos(angle),
        0
      )
        .applyAxisAngle(new THREE.Vector3(1, 0, 0), -drive.tilt)
        .add(new THREE.Vector3(drive.wheelX, drive.wheelY, drive.wheelZ));
      // A closed hand holds a bar at the roots of its fingers, off the palm by the bar's own
      // half and the flesh; and the hand is closed, its finger ends back round the rim.
      const [root, knuckle] = [point('Middle1' + side), point('Middle2' + side)];
      const palm = root.clone().lerp(knuckle, 0.5);
      const held = knuckle.sub(root).setLength(WRAPPED_BAR.along).add(palm);
      expect(held.distanceTo(rim)).toBeLessThan(drive.tube! + WRAPPED_BAR.out + 0.004);
      expect(point('Middle4' + side).distanceTo(rim)).toBeLessThan(0.045);
      expect(point('Foot' + side).y).toBeCloseTo(0.03, 4);
    }
    seat.restore();
    hands.restore();
  }
});
