import { beforeAll, describe, expect, it } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
// @ts-expect-error The decoder has no published TypeScript declarations.
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FARM_GAIT } from '../../../simulation/farmDay';
import { createBirdPose, createLivelyBird, type BirdId } from '../livelyBird';
import {
  createLivelyQuadruped,
  createQuadrupedPose,
  QUADRUPED_FRAMES,
  type QuadrupedId,
} from '../livelyQuadruped';

/** The delivered animal, shape and skin only, posed on the small skeleton. */
async function load(name: string) {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  const file = await io.read(`public/models/farm/${name}.glb`);
  for (const m of file.getRoot().listMaterials())
    m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null);
  for (const t of file.getRoot().listTextures()) t.dispose();
  for (const e of file.getRoot().listExtensionsUsed())
    if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
  const bytes = await io.writeBinary(file);
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
  const model = clone(scene) as THREE.Group;
  let mesh!: THREE.SkinnedMesh;
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
  });
  const points = () => {
    model.updateMatrixWorld(true);
    mesh.skeleton.update();
    return Array.from({ length: mesh.geometry.attributes.position.count }, (_, v) =>
      mesh.getVertexPosition(v, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)
    );
  };
  return { model, points };
}
const furthest = (a: THREE.Vector3[], b: THREE.Vector3[]) =>
  Math.max(...a.map((p, i) => p.distanceTo(b[i])));
const lowest = (points: THREE.Vector3[]) => Math.min(...points.map((p) => p.y));
/** The front of the face: in front of the forefeet and low once the head is down. */
const mouth = (rest: THREE.Vector3[]) => {
  const tip = Math.max(...rest.map((p) => p.z));
  return rest.flatMap((p, i) => (p.z > tip - 0.06 ? [i] : []));
};

describe.each(['cow', 'sheep', 'pig', 'horse'] as QuadrupedId[])('a lively %s', (kind) => {
  let rest: THREE.Vector3[];
  let posed: (pose: Partial<ReturnType<typeof createQuadrupedPose>>) => THREE.Vector3[];
  let hoof: (leg: number) => THREE.Vector3;
  const frame = QUADRUPED_FRAMES[kind];

  beforeAll(async () => {
    const { model, points } = await load(kind);
    rest = points();
    const four = createLivelyQuadruped(model, frame)!;
    posed = (pose) => {
      four.apply({ ...createQuadrupedPose(), ...pose });
      return points();
    };
    hoof = (leg) => four.joints.legs[leg].hoof.getWorldPosition(new THREE.Vector3());
  });

  it('stands exactly as delivered', () => {
    expect(furthest(posed({}), rest)).toBeLessThan(0.002);
  });

  it('puts its mouth in the grass, and not through the ground', () => {
    const down = posed({ graze: 1 });
    const face = Math.min(...mouth(rest).map((i) => down[i].y));
    expect(face).toBeLessThan(0.07);
    expect(lowest(down)).toBeGreaterThan(-0.05);
  });

  it('turns its head, both ways, and nothing behind the shoulders', () => {
    const [face] = mouth(rest);
    expect(posed({ look: 1 })[face].x).toBeGreaterThan(rest[face].x + 0.05);
    const right = posed({ look: -1 });
    expect(right[face].x).toBeLessThan(rest[face].x - 0.05);
    const behind = rest.flatMap((p, i) => (p.z < 0 ? [i] : []));
    expect(Math.max(...behind.map((i) => right[i].distanceTo(rest[i])))).toBeLessThan(0.02);
  });

  it('lies down on the ground, legs folded under it', () => {
    const lying = posed({ lieFront: 1, lieRear: 1 });
    const top = (list: THREE.Vector3[]) => Math.max(...list.map((p) => p.y));
    expect(top(rest) - top(lying)).toBeGreaterThan(frame.belly * 0.55);
    expect(lowest(lying)).toBeGreaterThan(-0.09);
    expect(lowest(lying)).toBeLessThan(0.03);
  });

  it('rests on one hip, the other hind leg beside it, and not splayed like a frog', () => {
    for (const side of [1, -1]) {
      posed({ lieFront: 1, lieRear: 1, side });
      const beside = Math.abs(hoof(side > 0 ? 2 : 3).x),
        under = Math.abs(hoof(side > 0 ? 3 : 2).x);
      expect(beside).toBeGreaterThan(under * 1.5);
    }
  });

  it('settles its weight on the ground: a broad flat belly, folded legs beside it', () => {
    if (!frame.rest) return;
    const [leg] = frame.rest.leg;
    const trunk = rest.flatMap((p, i) =>
      p.y > frame.hip * 0.8 && Math.abs(p.z) < frame.hip * 0.5 ? [i] : []
    );
    const feet = rest.flatMap((p, i) => (p.y < leg ? [i] : []));
    const wide = (list: THREE.Vector3[]) =>
      Math.max(...list.map((p) => p.x)) - Math.min(...list.map((p) => p.x));
    for (const side of [1, -1]) {
      const lying = posed({ lieFront: 1, lieRear: 1, side });
      expect(lowest(lying)).toBeGreaterThan(-0.001);
      const pressed = lying.filter((p, i) => p.y < 0.03 && rest[i].y > frame.knee);
      const body = wide(trunk.map((i) => lying[i]));
      expect(wide(pressed)).toBeGreaterThan(body * 0.5);
      // No stump under the belly or held out to the side.
      for (const i of feet) {
        expect(lying[i].y).toBeLessThan(frame.hip * 0.4);
        expect(Math.abs(lying[i].x)).toBeLessThan(body * 0.5 + frame.hip * 0.3);
      }
    }
  });

  it.each([0, 1])(
    'keeps a standing foot where it stands while the body goes over it, run %s',
    (run) => {
      const { cycle, run: long } = FARM_GAIT[kind];
      const ground = run ? long : cycle;
      for (let leg = 0; leg < 4; leg += 1) {
        const stands: number[] = [];
        let last: number | null = null,
          slip = 0,
          first = Infinity;
        for (let n = 0; n <= 96; n += 1) {
          const phase = (n / 48) * Math.PI * 2;
          posed({ phase, stride: 1, run });
          const foot = hoof(leg);
          first = Math.min(first, foot.y);
          const z = foot.z + (phase / (Math.PI * 2)) * ground;
          if (foot.y < frame.hoof + 0.002) {
            stands.push(n);
            if (last !== null) slip = Math.max(slip, Math.abs(z - last));
            last = z;
          } else last = null;
        }
        // Millimetres, and those as the foot comes down.
        expect(slip).toBeLessThan(0.006);
        expect(stands.length).toBeGreaterThan(30);
      }
    }
  );
});

describe.each(['chicken', 'crow'] as BirdId[])('a lively %s', (kind) => {
  it('stands as delivered, and brings its beak to the ground', async () => {
    const { model, points } = await load(kind);
    const rest = points();
    const bird = createLivelyBird(model, kind)!;
    bird.apply(createBirdPose());
    expect(furthest(points(), rest)).toBeLessThan(0.002);
    bird.apply({ ...createBirdPose(), graze: 1 });
    const down = points();
    const beak = rest.reduce((b, p, i) => (p.z > rest[b].z && p.y > 0.15 ? i : b), 0);
    expect(Math.abs(down[beak].y)).toBeLessThan(0.05);
    expect(lowest(down)).toBeGreaterThan(-0.05);
  });
});
