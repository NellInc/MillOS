import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
// @ts-expect-error The decoder has no published TypeScript declarations.
import draco3d from 'draco3dgltf';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { CreatureId } from '../../../../utils/modelLoader';
import { createCowRestMotion } from '../../cowRestMotion';
import { createHorseRestMotion } from '../../RiggedCreatureModel';
import { createLivelyQuadruped, QUADRUPED_FRAMES } from '../../livelyQuadruped';
import type { StrainId } from '../coats';
import { dressCreature } from '../dressCreature';
import { createYoungHerd } from '../youngHerd';

/** The delivered animal with an even brown picture in place of its own. */
async function load(name: CreatureId) {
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
  (mesh.material as THREE.MeshStandardMaterial).map = new THREE.Texture({
    width: 4,
    height: 4,
  } as HTMLImageElement);
  return { model, mesh };
}
const points = (model: THREE.Object3D, mesh: THREE.SkinnedMesh) => {
  model.updateMatrixWorld(true);
  mesh.skeleton.update();
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, v) =>
    mesh.getVertexPosition(v, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)
  );
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(120),
    }),
  } as unknown as null);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an animal in a coat of its own', () => {
  it.each([
    ['cow', 'belted', createCowRestMotion],
    ['horse', 'bay', createHorseRestMotion],
  ] as [CreatureId, StrainId, (m: THREE.Object3D) => unknown][])(
    'a %s dressed as %s still breathes, blinks, and gives everything back',
    async (creature, strain, restMotion) => {
      const { model, mesh } = await load(creature);
      const dressing = dressCreature(model, mesh, creature, strain);
      const four = createLivelyQuadruped(model, QUADRUPED_FRAMES[creature as 'cow'])!;
      const motion = restMotion(model);
      const body = mesh.geometry;
      expect(motion).not.toBeNull();
      const dressed = dressing.finish()!;
      expect(four).not.toBeNull();
      expect(mesh.geometry.attributes.position.count).toBeGreaterThan(
        body.attributes.position.count
      );
      const open = points(model, mesh);
      dressed.blink(1);
      const shut = points(model, mesh);
      const moved = open.filter((p, v) => p.distanceTo(shut[v]) > 0.002);
      expect(moved.length).toBeGreaterThan(10);
      expect(moved.length).toBeLessThan(400);
      dressed.dispose();
      expect(mesh.geometry).toBe(body);
    }
  );

  it('gives two strains of one kind two coats and one skin', async () => {
    const { model, mesh } = await load('cow');
    const [skin, stock] = [mesh.geometry, mesh.material];
    dressCreature(model, mesh, 'cow', 'friesian');
    const first = mesh.material as THREE.MeshStandardMaterial;
    expect(mesh.geometry).toBe(skin);
    mesh.material = stock;
    dressCreature(model, mesh, 'cow', 'ayrshire');
    const second = mesh.material as THREE.MeshStandardMaterial;
    const [a, b] = [first, second].map((m) => (m.map!.image as { data: Uint8Array }).data);
    let differ = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 20) differ += 1;
    expect(differ / (a.length / 4)).toBeGreaterThan(0.2);
  });

  it('thins the hen without a hole in her', async () => {
    const { model, mesh } = await load('chicken');
    const was = mesh.geometry.index!.count / 3;
    dressCreature(model, mesh, 'chicken', 'red');
    const { index, attributes } = mesh.geometry;
    expect(index!.count / 3).toBeLessThan(was * 0.65);
    const at = Array.from({ length: attributes.position.count }, (_, v) =>
      [attributes.position.getX(v), attributes.position.getY(v), attributes.position.getZ(v)]
        .map((n) => n.toFixed(5))
        .join()
    );
    const edges = new Map<string, number>();
    for (let t = 0; t < index!.count; t += 3)
      for (let n = 0; n < 3; n += 1) {
        const key = [at[index!.getX(t + n)], at[index!.getX(t + ((n + 1) % 3))]].sort().join('|');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    expect([...edges.values()].filter((n) => n === 1).length).toBeLessThan(12);
  });
});

it('draws all six young with one mesh, each on feet of its own', async () => {
  const [cow, sheep, pig] = await Promise.all((['cow', 'sheep', 'pig'] as const).map(load));
  const herd = createYoungHerd(
    { cow: cow.model, sheep: sheep.model, pig: pig.model },
    [0, 1, 2, 3, 4, 5]
  );
  const drawn: THREE.SkinnedMesh[] = [];
  herd.group.traverseVisible((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.layers.mask !== 0)
      drawn.push(o as THREE.SkinnedMesh);
  });
  expect(herd.bodies).toHaveLength(6);
  const body = drawn.filter((m) => m.name === 'farm-young-body');
  expect(body).toHaveLength(1);
  expect(body[0].geometry.index!.count / 3).toBeLessThan(10000);
  expect(Math.min(...points(herd.group, body[0]).map((p) => p.y))).toBeGreaterThan(-0.05);
  herd.dispose();
});
