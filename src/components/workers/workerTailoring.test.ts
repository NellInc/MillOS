import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, expect, it } from 'vitest';
import {
  createAccessoryDetail,
  journeyFitting,
  journeyHands,
  shapeWorkerLikeness,
} from './workerTailoring';
import { shapeCheeks, headFrame } from './workerPortrait';
import { sculptWorkerProfile } from './workerFacialProfile';
import { getWorkerAppearance, type WorkerMotionState } from './workerTypes';
import { consoleFingers } from './consoleFingers';
import { createWorkerFootwear } from './workerFootwear';
import { createWorkerHandheldMount } from './WorkerTools';
import { CLIP_GROUND_SPEED } from '../models/WorkerModel';
import {
  acknowledgeVisitor,
  forwardTransfer,
  visitorGreeting,
  WALK_VISITOR,
  coachPaper,
  createSeatedWorkerPose,
  createWorkerHandPose,
  easeWorkerGesture,
  createWorkerGesture,
  noticeDoor,
  COACH_PHASE,
  welcomeAboard,
  passingSails,
  passengerGesture,
  sampleWorkerGesture,
  sampleConsoleGesture,
} from './workerPose';
import { coachKeepsake } from './coachKeepsakes';
import { WORKER_EYE_CENTRES } from './SharedWorkerGeometries';
import { routeLeg } from '../../simulation/route42';
import { artTerm } from '../../runtime/artSwitches';

// The old rims are part of the clothes only without C6: there each head has a pair of its own.
const sculpted = artTerm('C6').value;
afterEach(() => {
  artTerm('C6').value = sculpted;
});
import { sampleCommunityBus } from '../../simulation/communityLife';

it('exchanges a look across the aisle and gives the open door priority', () => {
  function at(side: number, elapsed: number, door = 0) {
    const g = createWorkerGesture();
    const smile = passengerGesture(
      g,
      { side, bend: 0, brake: 0, door },
      elapsed + (side > 0 ? COACH_PHASE.post : COACH_PHASE.reader)
    );
    return { ...g, smile };
  }
  const reader = at(-1, 4.5),
    post = at(1, 4.5);
  expect(reader.lookYaw).toBeGreaterThan(0.8);
  expect(post.lookYaw).toBeLessThan(-1);
  expect(Math.min(reader.smile, post.smile)).toBeGreaterThan(0.7);
  expect(at(-1, 4.5, 1).lookYaw).toBeLessThan(0);
  expect(at(1, 4.5 + 21.6).lookYaw).toBeCloseTo(post.lookYaw, 8);
});

let ready: Promise<NodeIO> | undefined;
async function decoder() {
  const { default: draco } = await import('draco3dgltf');
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
}

async function dressedRig(body: 'masculine' | 'feminine') {
  const io = await (ready ??= decoder());
  const doc = await io.readBinary(
    new Uint8Array(readFileSync('public/models/worker/worker-' + body + '.glb'))
  );
  for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
  const bytes = await io.writeBinary(doc);
  return new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
}

it('drops subpixel fittings independently of body and tool visibility and restores them on a camera cut', () => {
  const detail = createAccessoryDetail();
  const mount = new THREE.Group(),
    tool = new THREE.Mesh();
  tool.visible = false;
  mount.add(tool);
  const release = detail.attach(mount)!;
  const view = new THREE.PerspectiveCamera(75, 1.6);
  const centre = new THREE.Vector3(0, 0, -176);
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(false);
  centre.z = -92;
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(false);
  view.zoom = 2;
  view.updateProjectionMatrix();
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(true);
  view.zoom = 1;
  view.updateProjectionMatrix();
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(true);
  centre.z = -176;
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(false);
  detail.update(view, centre, 540, false);
  expect(mount.visible).toBe(true);
  detail.update(view, centre, 540, true);
  centre.set(30, 1, -10);
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(true);
  expect(tool.visible).toBe(false);
  release();
  centre.z = -200;
  detail.update(view, centre, 540, true);
  expect(mount.visible).toBe(true);
  tool.geometry.dispose();
  (tool.material as THREE.Material).dispose();
});

it('keeps clothing on the seated riders and both sightlines clear on the borrowed rigs', async () => {
  artTerm('C6').value = 0;
  for (const id of ['meadow-post', 'meadow-traveller']) {
    const a = getWorkerAppearance('Passenger', '', id);
    const { scene, animations } = await dressedRig(a.bodyType);
    const source = scene
      .getObjectByName('Worker_Body')!
      .children.find(
        (m) => ((m as THREE.Mesh).material as THREE.Material).name === 'Skin'
      ) as THREE.SkinnedMesh;
    const head = scene.getObjectByName('Head')!,
      chest = scene.getObjectByName('Chest')!;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(animations.find((c) => c.name === 'worker-break')!).play();
    const group = new THREE.Group();
    group.add(scene);
    group.rotation.y = 1.7;
    group.position.set(17, 3, -35);
    const fitting = journeyFitting(source, a)!;
    group.add(fitting);
    expect(fitting.skeleton).toBe(source.skeleton);
    const g = fitting.geometry;
    expect(g.index!.count / 3).toBeLessThan(1300);
    const point = new THREE.Vector3();
    const intoChest = new THREE.Matrix4();
    const sample = (t: number) => {
      mixer.setTime(t);
      group.updateMatrixWorld(true);
      intoChest.copy(chest.matrixWorld).invert();
      return fitting
        .getVertexPosition(g.attributes.position.count - 1, point)
        .applyMatrix4(fitting.matrixWorld)
        .applyMatrix4(intoChest)
        .clone();
    };
    expect(sample(0.1).distanceTo(sample(0.9))).toBeLessThan(0.00001);
    const intoHead = head.matrixWorld.clone().invert();
    const [cx, y, z] = WORKER_EYE_CENTRES[a.bodyType];
    let rims = 0,
      minimum = Infinity;
    for (let i = 0; i < g.attributes.position.count; i++) {
      if (source.skeleton.bones[g.attributes.skinIndex.getX(i)] !== head) continue;
      fitting.getVertexPosition(i, point).applyMatrix4(fitting.matrixWorld).applyMatrix4(intoHead);
      if (point.z > z && point.y < y + 0.04) {
        minimum = Math.min(minimum, Math.hypot(Math.abs(point.x - cx) - 0.042, point.y - y));
        rims++;
      }
    }
    expect(rims > 0).toBe(id === 'meadow-post');
    expect(minimum).toBeGreaterThan(0.018);
    expect(journeyFitting(source, { ...a, hasHardHat: true })).toBeNull();
    const hand = journeyHands(source, a)!;
    const colour = source.geometry.attributes.color;
    const control = colour.array.slice();
    hand(true);
    expect(colour.array.some((c, i) => Math.abs(c - control[i]) > 0.1)).toBe(true);
    hand(false);
    expect(colour.array.every((c, i) => c === control[i])).toBe(true);
    fitting.material.dispose();
    g.dispose();
  }
}, 120000);

it('sews the waistcoats onto the moving shirts in one near draw without borrowing the shared buffers', async () => {
  artTerm('C6').value = 0;
  for (const id of ['meadow-post', 'meadow-traveller', 'village-shopkeeper']) {
    const a = getWorkerAppearance(id === 'village-shopkeeper' ? 'Shopkeeper' : 'Passenger', '', id);
    const { scene, animations } = await dressedRig(a.bodyType);
    const parts = scene.getObjectByName('Worker_Body')!.children as THREE.SkinnedMesh[];
    const matching = (names: string[]) =>
      parts.filter((m) => names.includes((m.material as THREE.Material).name));
    const source = matching(['Skin'])[0];
    const panels = matching(['Worker_Vest', 'Worker_Yellow', 'White', 'LightBrown']);
    const initial = panels.map((m) => m.geometry.getAttribute('position').clone());
    const plain = journeyFitting(source, a)!;
    const dressed = journeyFitting(source, a, panels)!;
    expect(dressed.skeleton).toBe(source.skeleton);
    expect(dressed.geometry.groups).toHaveLength(0);
    const first = plain.geometry.attributes.position.count;
    const count = dressed.geometry.attributes.position.count;
    expect(count - first).toBeGreaterThan(600);
    expect((dressed.geometry.index!.count - plain.geometry.index!.count) / 3).toBeLessThan(2300);
    const w = new THREE.Vector4(),
      p = new THREE.Vector3();
    for (let i = first; i < count; i++) {
      w.fromBufferAttribute(dressed.geometry.attributes.skinWeight as THREE.BufferAttribute, i);
      expect(w.x + w.y + w.z + w.w).toBeCloseTo(1, 5);
      expect(p.fromBufferAttribute(dressed.geometry.attributes.normal, i).length()).toBeCloseTo(
        1,
        4
      );
    }
    scene.add(dressed);
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(animations.find((c) => c.name === 'worker-break')!).play();
    const bounds = new THREE.Box3();
    for (const time of [0, 0.36, 1.31, 2.11]) {
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      for (let i = first; i < count; i++) bounds.expandByPoint(dressed.getVertexPosition(i, p));
    }
    const size = bounds.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(0.19);
    expect(size.y).toBeGreaterThan(0.3);
    expect(size.length()).toBeLessThan(0.88);
    panels.forEach((m, i) => {
      const attr = m.geometry.attributes.position;
      for (let j = 0; j < attr.count; j++)
        expect(
          p
            .fromBufferAttribute(attr, j)
            .distanceToSquared(new THREE.Vector3().fromBufferAttribute(initial[i], j))
        ).toBe(0);
    });
    for (const m of [plain, dressed]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}, 120000);

function rightHand(scene: THREE.Group) {
  const mesh = scene
    .getObjectByName('Worker_Body')!
    .children.find(
      (m) => ((m as THREE.Mesh).material as THREE.Material).name === 'Skin'
    ) as THREE.SkinnedMesh;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const right: number[] = [],
    indexPad = new Set<number>(),
    thumb = new Set<number>();
  for (let i = 0; i < position.count; i++) {
    for (let k = 0; k < 4; k++) {
      if (
        skinWeight.getComponent(i, k) > 0.25 &&
        /^(Index|Middle|Pinky|Ring|Thumb|Wrist)\d?R$/.test(
          mesh.skeleton.bones[skinIndex.getComponent(i, k)].name
        )
      ) {
        const joint = mesh.skeleton.bones[skinIndex.getComponent(i, k)].name;
        if (joint.startsWith('Index')) indexPad.add(i);
        if (joint.startsWith('Thumb')) thumb.add(i);
        right.push(i);
        break;
      }
    }
  }
  return { mesh, right, indexPad, thumb };
}

it('gives the valley regulars distinct profiles without moving the scalp, eyes or skin bindings', async () => {
  const locals = {
    'meadow-traveller': 'Passenger',
    'meadow-post': 'Passenger',
    'bus-arriving': 'Passenger',
    'bus-departing': 'Passenger',
    'village-baker': 'Baker',
    'village-neighbour': 'Resident',
    'village-gardener': 'Gardener',
    'village-shopkeeper': 'Shopkeeper',
    'village-cyclist': 'Cyclist',
  };
  const irises = new Set<string>();
  for (const body of ['masculine', 'feminine'] as const) {
    const { scene } = await dressedRig(body);
    scene.updateMatrixWorld(true);
    const mesh = scene
      .getObjectByName('Worker_Head')!
      .children.find(
        (part) =>
          (part as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.name === 'Skin'
      ) as THREE.SkinnedMesh;
    const frame = headFrame(mesh, scene.getObjectByName('Head'))!;
    const rest = mesh.geometry.clone();
    shapeCheeks(rest, frame);
    sculptWorkerProfile(rest, frame, body);
    const points = (g: THREE.BufferGeometry) =>
      Array.from({ length: g.attributes.position.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(frame)
      );
    const source = points(rest),
      index = rest.index!;
    const silhouettes = new Set<string>();
    for (const [id, role] of Object.entries(locals)) {
      const a = getWorkerAppearance(role, '', id);
      irises.add(a.eyeColor);
      const g = rest.clone();
      shapeWorkerLikeness(g, frame, { ...a, bodyType: body });
      const moved = points(g);
      silhouettes.add(moved.map((p) => Math.round(p.x * 1000)).join(','));
      expect(g.index!.array).toEqual(index.array);
      for (const name of ['skinWeight', 'skinIndex']) {
        const src = rest.attributes[name],
          out = g.attributes[name];
        let same = src.count === out.count;
        for (let i = 0; same && i < src.count; i++)
          same =
            src.getX(i) === out.getX(i) &&
            src.getY(i) === out.getY(i) &&
            src.getZ(i) === out.getZ(i) &&
            src.getW(i) === out.getW(i);
        expect(same).toBe(true);
      }
      expect(source.every((p, i) => (p.y < 0.084 && p.z > 0.054) || p.equals(moved[i]))).toBe(true);
      const n = new THREE.Vector3();
      expect(
        moved.every(
          (p, i) =>
            source[i].equals(p) ||
            Math.abs(n.fromBufferAttribute(g.attributes.normal, i).length() - 1) < 0.001
        )
      ).toBe(true);
      const before = new THREE.Triangle(),
        after = new THREE.Triangle();
      let minDot = 1,
        minAreaRatio = 1;
      const normalA = new THREE.Vector3(),
        normalB = new THREE.Vector3();
      for (let i = 0; i < index.count; i += 3) {
        const x = index.getX(i),
          y = index.getX(i + 1),
          z = index.getX(i + 2);
        before.set(source[x], source[y], source[z]);
        if (before.getArea() < 1e-10) continue;
        after.set(moved[x], moved[y], moved[z]);
        minAreaRatio = Math.min(minAreaRatio, after.getArea() / before.getArea());
        minDot = Math.min(minDot, before.getNormal(normalA).dot(after.getNormal(normalB)));
      }
      expect(minDot).toBeGreaterThan(0.9);
      expect(minAreaRatio).toBeGreaterThan(0.65);
      g.dispose();
    }
    rest.dispose();
    expect(silhouettes.size).toBe(Object.keys(locals).length);
  }
  expect(irises.size).toBe(Object.keys(locals).length);
});

it('welcomes a new arrival in turn, then returns to the page even with the doors still open', () => {
  const last = { doorAge: 4, open: false, inside: false };
  noticeDoor(last, 1, false, 1 / 30);
  expect(last.doorAge).toBe(0);
  for (let i = 0; i < 10; i++) noticeDoor(last, 1, false, 1 / 30);
  expect(welcomeAboard(last.doorAge, 1)).toBeGreaterThan(0.9);
  expect(welcomeAboard(last.doorAge, -1)).toBeLessThan(0.14);
  const held = last.doorAge;
  noticeDoor(last, 1, false, 0);
  expect(last.doorAge).toBe(held);
  noticeDoor(last, 1, false, 0.4);
  expect(welcomeAboard(last.doorAge, -1)).toBeGreaterThan(0.9);
  noticeDoor(last, 1, false, 5);
  expect(welcomeAboard(last.doorAge, 1)).toBe(0);
  expect(welcomeAboard(last.doorAge, -1)).toBe(0);
  noticeDoor(last, 1, true, 1 / 30);
  expect(last.doorAge).toBe(0);
  noticeDoor(last, 1, true, -1);
  expect(last.doorAge).toBe(4);
});

it('catches sight of the windmill through the side window, first the reader, then the carrier', () => {
  const bus = sampleCommunityBus(7.1);
  const g = createWorkerGesture();
  const first: number[] = [];
  for (const side of [-1, 1] as const) {
    let start = -1,
      seen = 0;
    for (let i = 0; i <= 250; i++) {
      routeLeg(bus, 'meadow', i / 250);
      const sails = passingSails(bus.x, bus.z, bus.rotation, side);
      if (!i || i === 250) expect(sails).toBe(0);
      if (sails < 0.55) continue;
      if (start === -1) start = i;
      seen++;
      expect(bus.rotation).toBeCloseTo(Math.PI);
      sampleWorkerGesture('rest', 5, g);
      const smile = passengerGesture(g, { side, sails, bend: 0, brake: 0, door: 0 }, 5);
      expect(g.lookYaw + g.twist).toBeCloseTo(-sails);
      expect(g.lookPitch).toBeCloseTo(-0.245);
      expect(smile).toBeGreaterThan(0.4);
    }
    expect(seen).toBeGreaterThan(20);
    first.push(start);
  }
  expect(first[1]).toBeGreaterThan(first[0]);
});

it('plants feet beyond the cushion and holds the letters or sketchbook through a bend without changing the restored skeleton', async () => {
  for (const id of ['meadow-post', 'meadow-traveller']) {
    const a = getWorkerAppearance('Passenger', '', id);
    const { scene, animations } = await dressedRig(a.bodyType);
    const group = new THREE.Group();
    group.scale.set(a.bodyScale, a.heightScale, a.bodyScale);
    group.add(scene);
    const clip = animations.find((c) => c.name === 'worker-break')!;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    mixer.update(0);
    group.updateMatrixWorld(true);
    const seat = createSeatedWorkerPose(scene, a.heightScale, a.bodyScale, clip, 'none', true)!;
    const point = (name: string) =>
      scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const before = point('Middle3R');
    const post = id === 'meadow-post',
      cue = { side: post ? (1 as const) : (-1 as const), brake: 0, bend: 0, door: 0 };
    let low = Infinity,
      high = -Infinity;
    const prior = new THREE.Vector3();
    for (let i = 0; i <= 120; i++) {
      const g = createWorkerGesture();
      cue.bend = Math.sin(i / 24);
      cue.brake = 0.5 + 0.5 * Math.sin(i / 30);
      passengerGesture(g, cue, i / 10);
      high = Math.max(high, g.toolY);
      low = Math.min(low, g.toolY);
      seat.apply(0, g, 0.06, cue.side);
      group.updateMatrixWorld(true);
      for (const side of ['L', 'R']) {
        const knee = point('LowerLeg' + side),
          boot = point('Foot' + side),
          elbow = point('LowerArm' + side),
          palm = point('Middle1' + side);
        expect(knee.z).toBeGreaterThan(0.445);
        expect(boot.y).toBeCloseTo(0.03, 4);
        expect(elbow.y).toBeLessThan(point('UpperArm' + side).y);
        expect(Math.abs(palm.x - g.toolX)).toBeCloseTo(post ? 0.12 : 0.194, 1);
        expect(Math.hypot(palm.y - g.toolY, palm.z - g.toolZ)).toBeLessThan(0.137);
      }
      const wrist = point('WristL');
      if (i) expect(wrist.distanceTo(prior)).toBeLessThan(0.065);
      prior.copy(wrist);
      seat.restore();
      expect(point('Middle3R').distanceTo(before)).toBeLessThan(1e-6);
    }
    const prop = coachKeepsake(post);
    const pos = prop.geometry.getAttribute('position') as THREE.BufferAttribute;
    const start = pos.updateRanges[0].start;
    const idle = pos.array.slice();
    const hinge = new THREE.Matrix4(),
      pitch = new THREE.Matrix4();
    const g = createWorkerGesture(),
      right = new THREE.Vector3();
    const fingers = createWorkerHandPose(scene, animations);
    const state: WorkerMotionState = {
      activity: 'break',
      enabled: true,
      seated: true,
      groundSpeed: 0,
      phase: 0,
      passenger: cue,
    };
    const { mesh, right: skin, indexPad, thumb } = rightHand(scene);
    const vertex = new THREE.Vector3(),
      local = new THREE.Matrix4();
    let peak = 0,
      worstThumb = 0,
      contactFrames = 0,
      clearance = Infinity,
      maxGap = 0,
      maxJump = 0;
    for (let frame = 0; frame <= 180; frame++) {
      const t = 14.5 + frame / 27;
      sampleWorkerGesture('rest', t, g);
      cue.bend = Math.cos(t * 1.79);
      passengerGesture(g, cue, t);
      mixer.setTime(t);
      fingers.apply(state, 'none', g, 1 / 27);
      group.updateMatrixWorld(true);
      seat.apply(0, g, 0.06, cue.side);
      group.updateMatrixWorld(true);
      prop.animate(g.holdY);
      const palm = point('Middle1R');
      if (frame) maxJump = Math.max(maxJump, palm.distanceTo(right));
      right.copy(palm);
      if (g.point === 1) {
        pitch.makeRotationX(g.toolPitch).setPosition(g.toolX, g.toolY, g.toolZ);
        coachPaper(hinge, post, g.holdY);
        if (g.holdY === 1) {
          const target = new THREE.Vector3(post ? 0 : -0.0875, 0, 0)
            .applyMatrix4(hinge)
            .applyMatrix4(pitch);
          const head = scene.getObjectByName('Head')!;
          const eyes = new THREE.Vector3()
            .fromArray(WORKER_EYE_CENTRES[a.bodyType])
            .applyMatrix4(head.matrixWorld);
          const line = new THREE.Vector3(0, 0, 1).transformDirection(head.matrixWorld);
          expect(line.angleTo(target.sub(eyes))).toBeLessThan(Math.PI / 8);
        }
        const edge = new THREE.Vector3(post ? -0.083 : -0.117, 0, post ? -0.012 : -0.063)
          .applyMatrix4(hinge)
          .applyMatrix4(pitch);
        // A knuckle can track a sheet perfectly while the finger goes
        // straight through. Measure against the skinned hand in paper space.
        mesh.skeleton.update();
        local.multiplyMatrices(pitch, hinge).invert().multiply(mesh.matrixWorld);
        let nearest = Infinity,
          print = Infinity;
        for (const i of skin) {
          mesh.getVertexPosition(i, vertex).applyMatrix4(local);
          const dx = Math.max(vertex.x - (post ? 0.086 : 0), -vertex.x - (post ? 0.086 : 0.175));
          const dz = Math.abs(vertex.z) - (post ? 0.051 : 0.1155);
          const dy = Math.abs(vertex.y) - (post ? 0.0015 : 0.0005);
          clearance = Math.min(clearance, Math.max(dx, dy, dz));
          const gap = Math.hypot(Math.max(dx, 0), Math.abs(vertex.y), Math.max(dz, 0));
          if (indexPad.has(i)) nearest = Math.min(nearest, gap);
          if (thumb.has(i)) print = Math.min(print, gap);
        }
        contactFrames++;
        maxGap = Math.max(maxGap, nearest);
        worstThumb = Math.max(worstThumb, print);
        expect(point('LowerArmR').y).toBeLessThan(point('UpperArmR').y);
        peak = Math.max(peak, edge.y);
      }
      seat.restore();
      fingers.restore();
    }
    expect(contactFrames).toBeGreaterThan(110);
    expect(clearance).toBeGreaterThan(-0.00025);
    if (post) expect(worstThumb).toBeLessThan(0.005);
    expect(peak).toBeGreaterThan(post ? 0.996 : 0.957);
    expect(maxGap).toBeLessThan(0.003);
    expect(maxJump).toBeLessThan(0.033);
    prop.animate(1);
    expect(pos.array.slice(start)).not.toEqual(idle.slice(start));
    expect(pos.array.slice(0, start)).toEqual(idle.slice(0, start));
    const revision = pos.version;
    prop.animate(1);
    expect(pos.version).toBe(revision);
    prop.animate(0);
    expect(pos.array).toEqual(idle);
    prop.geometry.dispose();
    if (post) expect(high - low).toBeLessThan(0.01);
    else expect(high - low).toBeGreaterThan(0.115);
  }
}, 120000);

it('answers a real visitor at their eye height, keeping hands on mobility aids, work and the road', () => {
  const person = new THREE.Group();
  const motion: WorkerMotionState = {
    activity: 'idle',
    enabled: true,
    groundSpeed: 0,
    seated: false,
    phase: 0,
  };
  person.position.set(5, 0.8, 16);
  person.rotation.y = Math.PI / 2;
  const player = new THREE.Vector3(6.2, 2.02, 16.42);
  const gesture = createWorkerGesture();
  function look(t: number) {
    sampleWorkerGesture('idle', t, gesture);
    return visitorGreeting(t, motion, true, gesture);
  }
  expect(acknowledgeVisitor(motion, person, 1, player)).toBe(true);
  expect(motion.encounterId).toBe(WALK_VISITOR);
  expect(look(1)).toBeGreaterThan(0.7);
  expect(gesture.lookPitch).toBeGreaterThan(0.26);
  expect(gesture.lookYaw).toBeLessThan(-0.27);
  expect(gesture.greetingLift).toBe(1);
  expect(look(4)).toBe(0);
  expect(gesture.greetingLift).toBe(0);
  player.y = 2.48;
  motion.mobility = 'wheelchair';
  motion.cycling = true;
  expect(acknowledgeVisitor(motion, person, 1, player)).toBe(true);
  expect(look(1)).toBeGreaterThan(0.7);
  expect(gesture.lookPitch).toBeLessThan(-0.32);
  expect(gesture.greetingLift).toBe(0);
  motion.cycling = false;
  motion.mobility = 'long-cane';
  expect(look(1)).toBeGreaterThan(0.7);
  expect(gesture.greetingLift).toBe(0);
  expect(acknowledgeVisitor(motion, person, 1, new THREE.Vector3(3, 2.02, 16))).toBe(false);
  for (const extra of [
    { activity: 'working' as const },
    { cartGrip: 'pull' as const },
    { enabled: false },
    { briefing: true },
  ]) {
    expect(acknowledgeVisitor({ ...motion, ...extra }, person, 1, player)).toBe(false);
  }
});

it.each(['masculine', 'feminine'] as const)(
  'clears both swinging soles and restores the %s walk after a cart grip',
  async (body) => {
    const { scene, animations } = await dressedRig(body);
    const height = body === 'masculine' ? 0.96 : 1.04;
    const root = new THREE.Group();
    root.scale.set(1.02, height, 1.02);
    root.add(scene);
    const clip = animations.find((c) => c.name === 'worker-walk')!;
    const pose = createSeatedWorkerPose(
      scene,
      height,
      1.02,
      animations.find((c) => c.name === 'worker-break')
    );
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    const stride =
      clip.duration *
      CLIP_GROUND_SPEED[body].walk *
      scene.getObjectByName('CharacterArmature')!.scale.x;
    const point = new THREE.Vector3();
    const pelvis = scene.getObjectByName('Body')!;
    for (const phase of [0.3, 0.8]) {
      mixer.setTime(phase * clip.duration);
      root.updateMatrixWorld(true);
      const before = pelvis.matrixWorld.clone();
      expect(pose.applyGroundContact(undefined, phase, stride, false, 1, body)).toBe(true);
      pose.applyTask('push');
      root.updateMatrixWorld(true);
      let swing = Infinity,
        stance = Infinity;
      scene.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh || !mesh.parent?.name.includes('Worker_Feet')) return;
        for (let j = 0; j < mesh.geometry.attributes.position.count; j++) {
          mesh.getVertexPosition(j, point).applyMatrix4(mesh.matrixWorld);
          if (point.x > 0 === phase > 0.5) swing = Math.min(swing, point.y);
          else stance = Math.min(stance, point.y);
        }
      });
      expect(swing).toBeGreaterThan(0.025);
      expect(stance).toBeGreaterThanOrEqual(-0.0001);
      expect(stance).toBeLessThan(0.005);
      pose.restore();
      root.updateMatrixWorld(true);
      expect(pelvis.matrixWorld.elements).toEqual(before.elements);
    }
  }
);

it('locks both real soles throughout loaded midstance on both rigs, including the faster right run track', async () => {
  for (const body of ['masculine', 'feminine'] as const) {
    const { scene, animations } = await dressedRig(body);
    const root = new THREE.Group();
    root.add(scene);
    root.scale.set(1.05, 0.963, 1.05);
    root.updateMatrixWorld(true);
    const shoes: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || !mesh.parent?.name.includes('Worker_Feet')) return;
      if ((mesh.material as THREE.Material).name === (body === 'masculine' ? 'Grey' : 'Black'))
        mesh.geometry = createWorkerFootwear(mesh, body === 'masculine' ? 'boot' : 'shoe')!;
      shoes.push(mesh);
    });
    const scale = scene.getObjectByName('CharacterArmature')!.scale.x;
    const point = new THREE.Vector3();
    const state = createSeatedWorkerPose(scene, root.scale.y, root.scale.x)!;
    const mixer = new THREE.AnimationMixer(scene);
    for (const clipName of ['walk', 'run'] as const) {
      const clip = animations.find((c) => c.name === 'worker-' + clipName)!;
      const action = mixer.clipAction(clip);
      action.play();
      const run = clipName === 'run';
      const stride = CLIP_GROUND_SPEED[body][clipName] * scale * clip.duration;
      const pose = (phase: number, plant: boolean) => {
        state.restore();
        mixer.setTime(clip.duration * (phase % 1));
        root.position.z = phase * stride * root.scale.z;
        root.updateMatrixWorld(true);
        expect(
          state.applyGroundContact(
            undefined,
            phase % 1,
            stride,
            run,
            forwardTransfer(0, plant ? stride / 42 : 0, 0)
          )
        ).toBe(true);
        root.updateMatrixWorld(true);
        for (const m of shoes) m.skeleton.update();
      };
      for (const i of [0, 1]) {
        pose((run ? 0.59 : 0.22) + i * 0.5, false);
        let low = Infinity,
          vertex = -1,
          sole = shoes[0];
        for (const mesh of shoes) {
          for (let j = 0; j < mesh.geometry.attributes.position.count; j++) {
            mesh.getVertexPosition(j, point).applyMatrix4(mesh.matrixWorld);
            if (point.x * (i ? -1 : 1) > 0.005 && point.y < low) {
              low = point.y;
              vertex = j;
              sole = mesh;
            }
          }
        }
        expect(vertex).toBeGreaterThanOrEqual(0);
        const spans = [false, true].map((plant) => {
          const box = new THREE.Box3();
          for (let k = 0; k <= 24; k++) {
            pose(i * 0.5 + (run ? 0.512 + k * 0.0058 : 0.106 + k * 0.0088), plant);
            box.expandByPoint(sole.getVertexPosition(vertex, point).applyMatrix4(sole.matrixWorld));
            if (plant) {
              let bottom = Infinity;
              for (const shoe of shoes) {
                for (let v = 0; v < shoe.geometry.attributes.position.count; v++) {
                  shoe.getVertexPosition(v, point).applyMatrix4(shoe.matrixWorld);
                  if (point.x * (i ? -1 : 1) > 0.005) bottom = Math.min(bottom, point.y);
                }
              }
              const phase = body + ' ' + clipName + ' support ' + i + '/' + k;
              expect(bottom, phase).toBeGreaterThanOrEqual(-0.0001);
              expect(bottom, phase).toBeLessThan(0.005);
            }
          }
          expect(box.min.y).toBeGreaterThanOrEqual(-0.0001);
          return box.getSize(new THREE.Vector3());
        });
        const context = body + ' ' + clipName + ' ' + i;
        expect(spans[1].z, context).toBeLessThan(0.004);
        expect(spans[1].z, context).toBeLessThan(0.5 * spans[0].z);
        expect(spans[1].x, context).toBeLessThan(0.003);
      }
      state.restore();
      action.stop();
    }
  }
}, 120000);

it('pins only a travelling, forward-facing step and releases it through the turn', () => {
  expect(forwardTransfer(0, 0, 0)).toBe(0);
  expect(forwardTransfer(-0.08, 0, -Math.PI / 2)).toBe(1);
  expect(forwardTransfer(0.08, 0, -Math.PI / 2)).toBe(0);
  expect(forwardTransfer(0, 0.08, Math.PI / 2)).toBe(0);
  expect(forwardTransfer(0, 0.08, Math.PI / 6)).toBeGreaterThan(0);
  expect(forwardTransfer(0, 0.08, Math.PI / 6)).toBeLessThan(1);
});

it('traces each stock row with a finger pad and clears the clipboard to point at the shelf', async () => {
  const p = new THREE.Vector3();
  const engine: WorkerMotionState = {
    activity: 'working',
    groundSpeed: 0,
    seated: false,
    phase: 0,
    enabled: true,
  };
  for (const body of ['masculine', 'feminine'] as const) {
    const { scene, animations } = await dressedRig(body);
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(animations.find((c) => c.name === 'worker-inspect')!).play();
    mixer.update(0);
    const pose = createSeatedWorkerPose(scene, 1, 1, undefined, 'clipboard')!;
    const fingers = createWorkerHandPose(scene, animations);
    const grip = createWorkerHandheldMount(scene, 'clipboard')!;
    const board = new THREE.Object3D();
    board.position.set(...grip.position);
    board.rotation.set(...grip.rotation);
    board.scale.set(...grip.scale);
    scene.getObjectByName('WristL')!.add(board);
    const { mesh, right } = rightHand(scene);
    expect(right.length).toBeGreaterThan(40);
    const g = createWorkerGesture(),
      target = createWorkerGesture(),
      local = new THREE.Matrix4();
    const world = (bone: string) =>
      scene.getObjectByName(bone)!.getWorldPosition(new THREE.Vector3());
    const rows = new Set<number>();
    let bend = 0,
      until = 0;
    for (let frame = 0; frame < 120; frame++) {
      pose.restore();
      fingers.restore();
      mixer.setTime(frame / 10);
      sampleWorkerGesture('stocktake', frame / 10, target);
      easeWorkerGesture(g, target, 0.1, frame === 0);
      fingers.apply(engine, 'clipboard', g, 0.1);
      scene.updateMatrixWorld(true);
      pose.applyWork('stocktake', g);
      scene.updateMatrixWorld(true);
      mesh.skeleton.update();
      local.copy(board.matrixWorld).invert().multiply(mesh.matrixWorld);
      const wrist = world('WristR');
      bend = Math.max(
        bend,
        wrist.sub(world('LowerArmR')).angleTo(world('Middle1R').sub(world('WristR')))
      );
      let nearest = Infinity;
      for (const i of right) {
        mesh.getVertexPosition(i, p).applyMatrix4(local);
        if (Math.abs(p.x) > 0.06 || Math.abs(p.y) > 0.08) continue;
        until = Math.min(until, p.z - 0.009);
        nearest = Math.min(nearest, Math.hypot(p.x - g.offX, p.y - g.offY, p.z - 0.0095));
      }
      if (frame < 51 && g.offZ < 0.001) {
        expect(nearest, body + ' trace ' + frame).toBeLessThan(0.004);
        rows.add(Math.round(g.offY / 0.03));
      }
    }
    expect(rows).toEqual(new Set([1, 0, -1]));
    expect(until).toBeGreaterThan(-0.00025);
    expect(bend).toBeLessThan(Math.PI / 3);
  }
});

it.each(['masculine', 'feminine'] as const)(
  'releases the %s console fingers between individual strokes without changing either wrist',
  async (body) => {
    const { scene, animations } = await dressedRig(body);
    const wing = body === 'masculine' ? -1 : 1;
    const a = getWorkerAppearance('Operator', '#237775', 'gallery-' + wing);
    const clip = animations.find((c) => c.name === 'worker-break')!;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    const hand = createWorkerHandPose(scene, animations);
    const seated = createSeatedWorkerPose(scene, a.heightScale, a.bodyScale, clip);
    const keys = consoleFingers(scene, a.heightScale)!;
    const stroke = createWorkerGesture();
    const motion: WorkerMotionState = {
      activity: 'working',
      enabled: true,
      seated: true,
      phase: 0,
      groundSpeed: 0,
      consoleSide: wing,
    };
    const bases = ['Index', 'Middle', 'Ring', 'Pinky'].flatMap((name) =>
      ['L', 'R'].map((side) => scene.getObjectByName(name + '1' + side)!)
    );
    const tips = bases.map((b) => scene.getObjectByName(b.name.replace('1', '4'))!);
    const wrists = ['WristL', 'WristR'].map((name) => scene.getObjectByName(name)!);
    let min = Infinity,
      max = 0,
      changes = 0,
      variation = 0;
    for (let i = 0; i < 120; i++) {
      const t = i / 20;
      hand.restore();
      seated.restore();
      mixer.setTime(t);
      scene.updateMatrixWorld(true);
      sampleConsoleGesture(t, wing, stroke);
      hand.apply(motion, 'none', stroke, 0.05);
      seated.apply(0, stroke);
      seated.applyConsole(t, wing, stroke);
      scene.updateMatrixWorld(true);
      const original = bases.map((b) => b.quaternion.clone());
      const saved = wrists.map((w) => w.matrixWorld.clone());
      keys.apply(t, stroke);
      scene.updateMatrixWorld(true);
      wrists.forEach((w, j) => expect(w.matrixWorld.equals(saved[j])).toBe(true));
      const angles = bases.map((b, j) => b.quaternion.angleTo(original[j]));
      if (stroke.workStroke === 0)
        bases.forEach((b, j) => expect(b.quaternion.equals(original[j])).toBe(true));
      if (stroke.workStroke > 0.99) {
        const y = tips.map((m) => m.matrixWorld.elements[13] * a.heightScale);
        min = Math.min(min, ...y);
        max = Math.max(max, ...y);
        changes += angles.filter((x) => x > 0.05).length;
        variation = Math.max(variation, Math.abs(angles[0] - angles[2]));
      }
      keys.restore();
      bases.forEach((b, j) => expect(b.quaternion.equals(original[j])).toBe(true));
    }
    process.stdout.write(JSON.stringify({ body, min, max, changes, variation }) + '\n');
    expect(changes).toBeGreaterThan(50);
    expect(variation).toBeGreaterThan(0.12);
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
);

it('fits the spectacle wearer’s console waistcoat without fitting another pair of glasses', async () => {
  const { scene } = await dressedRig('masculine');
  const parts = scene.getObjectByName('Worker_Body')!.children as THREE.SkinnedMesh[];
  const source = parts.find((m) => (m.material as THREE.Material).name === 'Skin')!;
  const panels = parts.filter((m) =>
    ['Worker_Vest', 'Worker_Yellow', 'White', 'LightBrown'].includes(
      (m.material as THREE.Material).name
    )
  );
  const appearance = {
    ...getWorkerAppearance('Operator', '#425982', 'gallery--1'),
    bodyType: 'masculine',
    hairStyle: 'short',
    hasHardHat: false,
    hasHearingProtection: false,
    hasLabCoat: false,
    hasVest: false,
    hasSafetyGlasses: true,
    workAction: 'none',
  } as const;
  expect(journeyFitting(source, appearance, panels)).toBeNull();
  const kit = journeyFitting(source, appearance, panels, true)!;
  const head = source.skeleton.bones.findIndex((b) => b.name === 'Head');
  const { position, skinIndex, skinWeight } = kit.geometry.attributes;
  expect(position.count).toBeGreaterThan(900);
  let headWeight = 0;
  for (let i = 0; i < position.count; i++)
    for (let j = 0; j < 4; j++)
      if (skinIndex.getComponent(i, j) === head) headWeight += skinWeight.getComponent(i, j);
  expect(headWeight).toBe(0);
  kit.geometry.dispose();
  kit.material.dispose();
});
