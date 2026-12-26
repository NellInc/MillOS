import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, expect, it, vi } from 'vitest';
import { WORK_POSTS } from '../../constants/workPosts';

const stage = vi.hoisted(() => ({ on: true }));
vi.mock('../../runtime/artSwitches', async (real) => ({
  ...(await real<object>()),
  artOn: (id: string) => id === 'C5' && stage.on,
}));
import { createPostCue, stepPost } from './postJobs';
import { CARRY, createToolCarry } from './workerCarry';
import { createSeatedWorkerPose, createWorkerGesture } from './workerPose';
import { TOOL_SIZE, toolBody, type CarriedTool } from './workerToolCraft';

const BODIES = ['masculine', 'feminine'] as const;
const TOOLS = ['clipboard', 'tablet', 'sample-kit'] as const;
const people: Record<string, THREE.Group> = {};
beforeAll(async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
  for (const body of BODIES) {
    const doc = await io.readBinary(
      new Uint8Array(readFileSync(`public/models/worker/worker-${body}.glb`))
    );
    for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
    const bytes = await io.writeBinary(doc);
    people[body] = (await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '')).scene;
  }
}, 60_000);

const NONE = { read: 0, aside: 0, lap: 0 };
/** Somebody standing with a tool, in one way of holding it. */
function hold(body: (typeof BODIES)[number], tool: CarriedTool, now = NONE, share?: number) {
  const model = people[body];
  model.scale.set(0.97, 1.04, 0.97);
  model.updateMatrixWorld(true);
  const pose = createSeatedWorkerPose(model, 1.04, 0.97, undefined, tool);
  const carry = createToolCarry(model, tool, {
    bodyType: body,
    bodyScale: 0.97,
    heightScale: 1.04,
  })!;
  const held = new THREE.Object3D();
  pose.applyIdle(createWorkerGesture());
  carry.weigh(now);
  const grip = carry.solve(held);
  grip.share = share ?? grip.share;
  pose.holdTool(grip);
  model.updateMatrixWorld(true);
  const joint = (name: string) =>
    model.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
  const palm = joint('Middle1L').lerp(joint('Middle2L'), 0.5);
  const elbow = joint('LowerArmL');
  const shoulder = joint('UpperArmL');
  pose.restore();
  return { held, grip, palm, elbow, shoulder };
}

it('makes a board that takes a full page and a tablet of a tablet’s size', () => {
  const [wide, high] = TOOL_SIZE.clipboard;
  expect(wide).toBeGreaterThan(0.21);
  expect(high).toBeGreaterThan(0.297);
  for (const tool of TOOLS) {
    const box = toolBody(tool).boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    expect(size.y, tool).toBeGreaterThan(0.25);
    // The workers' own enamel draws it: the attributes are its neighbours'.
    expect(Object.keys(toolBody(tool).attributes).sort()).toEqual([
      'color',
      'normal',
      'position',
      'uv',
    ]);
  }
});

it('puts the palm on the tool, with a bent elbow, in every way of holding it', () => {
  for (const body of BODIES)
    for (const tool of TOOLS)
      // Whoever reads: the engineer, on the taller-shouldered rig, and the men with a board.
      for (const now of [
        NONE,
        ...(CARRY[tool].read && (tool === 'tablet') === (body === 'feminine')
          ? [{ ...NONE, read: 1 }]
          : []),
      ]) {
        const { grip, palm, elbow, shoulder } = hold(body, tool, now);
        expect(palm.distanceTo(grip.at), `${body} ${tool}`).toBeLessThan(0.02);
        expect(elbow.y, `${body} ${tool}`).toBeLessThan(shoulder.y - 0.12);
        expect(grip.share).toBe(1);
      }
});

it('keeps a board clear of the ribs and its page turned in to the leg', () => {
  for (const body of BODIES)
    for (const tool of ['clipboard', 'tablet'] as const) {
      const { held } = hold(body, tool);
      const [w, h, t] = TOOL_SIZE[tool];
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          const p = new THREE.Vector3((x * w) / 2, (y * h) / 2, -t / 2)
            .applyQuaternion(held.quaternion)
            .add(held.position);
          // Half the breadth of the ribs is 0.15 m, and half their depth 0.125, about z 0.05.
          expect(Math.hypot(p.x / 0.15, (p.z - 0.05) / 0.125), `${body} ${tool}`).toBeGreaterThan(
            1
          );
        }
      const face = new THREE.Vector3(0, 0, 1).applyQuaternion(held.quaternion);
      expect(face.x).toBeLessThan(-0.9);
      expect(Math.abs(face.y)).toBeLessThan(0.15);
    }
});

it('lets go when the hand is wanted, and sets the carrier on the floor', () => {
  const { held, grip } = hold('feminine', 'sample-kit', { ...NONE, aside: 1 });
  expect(grip.share).toBe(0);
  expect(held.position.y + toolBody('sample-kit').boundingBox!.min.y).toBeCloseTo(0, 2);
  expect(hold('masculine', 'clipboard', { ...NONE, lap: 1 }).grip.share).toBe(0);
});

it('brings the hand to the tool by degrees, not at the last moment', () => {
  // To the board held up to be read: one that hangs at the hip is where the hand hangs already.
  const [free, half, full] = [0, 0.5, 1].map(
    (share) => hold('masculine', 'clipboard', { ...NONE, read: 1 }, share).palm
  );
  const way = free.distanceTo(full);
  expect(way).toBeGreaterThan(0.2);
  expect(half.distanceTo(free)).toBeGreaterThan(way * 0.25);
  expect(half.distanceTo(full)).toBeGreaterThan(way * 0.25);
});

it('leaves the left hand its tool at the desk, the barrier and the oil ports, and only there', () => {
  const at = (id: string, post: keyof typeof WORK_POSTS) => {
    const [x, , z] = WORK_POSTS[post].stand;
    const own = { working: true, own: 0, delta: 0, cut: true, stopped: false, reach: 1 };
    return stepPost(createPostCue(), { id, x, z, hour: 12, wheels: false, ...own })!;
  };
  stage.on = true;
  expect(at('mill-supervisor', 'shiftDesk').left).toBe(0);
  expect(at('mill-supervisor', 'barrier').left).toBe(0);
  expect(at('mill-engineer', 'engineer').left).toBe(0);
  expect(at('mill-quality', 'quality').left).toBeUndefined();
  stage.on = false;
  expect(at('mill-supervisor', 'shiftDesk')).not.toHaveProperty('left');
  stage.on = true;
});

it('writes with a pen: its nib is on the line, and it stands up out of the page', () => {
  for (const body of BODIES) {
    const model = people[body];
    model.scale.set(1, 1, 1);
    model.updateMatrixWorld(true);
    const pose = createSeatedWorkerPose(model, 1, 1, undefined, 'clipboard');
    const carry = createToolCarry(model, 'clipboard', {
      bodyType: body,
      bodyScale: 1,
      heightScale: 1,
    })!;
    const held = new THREE.Object3D(),
      nib = new THREE.Object3D();
    const line = { ...createWorkerGesture(), offX: 0.02, offY: -0.02, offZ: 0 };
    pose.applyIdle(line);
    carry.weigh({ ...NONE, read: 1 });
    pose.holdTool(carry.solve(held));
    held.updateMatrix();
    pose.writeOnPage(held.matrix, line, 1, nib);
    const [, , thick] = TOOL_SIZE.clipboard;
    expect(nib.position.z - thick / 2, body).toBeGreaterThan(0.002);
    expect(nib.position.z - thick / 2, body).toBeLessThan(0.008);
    expect(Math.abs(nib.position.x - 0.031), body).toBeLessThan(0.01);
    expect(Math.abs(nib.position.y + 0.031), body).toBeLessThan(0.01);
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(nib.quaternion).z, body).toBeGreaterThan(
      0.05
    );
    pose.restore();
  }
});
