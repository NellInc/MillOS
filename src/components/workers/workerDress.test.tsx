import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';

const stage = vi.hoisted(() => ({
  on: new Set(['C7', 'C8']),
  frame: null as null | ((state: unknown, delta: number) => void),
  assets: {} as Record<string, unknown>,
  model: null as unknown,
}));
vi.mock('../../runtime/artSwitches', async (real) => ({
  ...(await real<object>()),
  artOn: (id: string) => stage.on.has(id),
}));
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => (stage.frame = callback),
  createPortal: (children: React.ReactNode) => children,
}));
vi.mock('../../utils/dracoLoader', () => ({
  useDracoGLTF: (path: string) => stage.assets[/feminine/.test(path) ? 'feminine' : 'masculine'],
}));
vi.mock('three/addons/utils/SkeletonUtils.js', async (real) => {
  const { clone } = await real<{ clone: (o: THREE.Object3D) => THREE.Object3D }>();
  return { clone: (scene: THREE.Object3D) => (stage.model = clone(scene)) };
});
import { WorkerModel } from '../models/WorkerModel';
import { getWorkerAppearance, type WorkerMotionState } from './workerTypes';

beforeAll(async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
  for (const body of ['masculine', 'feminine']) {
    const doc = await io.readBinary(
      new Uint8Array(readFileSync(`public/models/worker/worker-${body}.glb`))
    );
    for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
    const bytes = await io.writeBinary(doc);
    stage.assets[body] = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
  }
}, 60_000);
afterEach(cleanup);

const roleOf = (id: string) => COMMUNITY_ROSTER.find((p) => p.id === id)?.role ?? 'Baker';
function meet(id: string, walking = false) {
  const motion: WorkerMotionState = {
    activity: walking ? 'walking' : 'idle',
    groundSpeed: walking ? 1.2 : 0,
    seated: false,
    phase: 0.4,
    enabled: true,
  };
  const appearance = getWorkerAppearance(roleOf(id), '#597665', id);
  const view = render(<WorkerModel appearance={appearance} motion={motion} />);
  // The mock leaves the tool a plain element: give it what the frame writes to.
  const tool = view.container.querySelector('[name="worker-held-tool"]');
  if (tool) Object.assign(tool, { position: new THREE.Vector3(), rotation: new THREE.Euler() });
  const model = stage.model as THREE.Group;
  const skins: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh);
  });
  return { ...view, model, skins };
}
/** The cloth as its bones have it now. */
function asWorn(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry.clone();
  const from = mesh.geometry.getAttribute('position');
  const p = new Float32Array(from.count * 3);
  const v = new THREE.Vector3();
  mesh.skeleton.update();
  for (let i = 0; i < from.count; i++)
    mesh
      .applyBoneTransform(i, v.fromBufferAttribute(from, i))
      .applyMatrix4(mesh.matrixWorld)
      .toArray(p, i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
}
const isLegs = (m: THREE.SkinnedMesh) => /Worker_Legs/.test(m.parent?.name ?? '');

it.each([
  ['mill-quality', 'quality-authored-lab-coat'],
  ['mill-operator-west', 'quality-authored-lab-coat'],
  ['village-baker', 'baker-authored-apron'],
  ['daily-loaf', 'baker-authored-apron'],
])(
  'lets no trousers show through the front of %s’s cloth, standing or walking',
  (id, name) => {
    for (const walking of [false, true]) {
      const { skins, model, unmount } = meet(id, walking);
      const cloth = skins.find((m) => m.name === name)!;
      expect(cloth, id).toBeDefined();
      const where: string[] = [];
      let seen = 0,
        asked = 0;
      for (const step of walking ? [40, 9, 9, 9] : [20]) {
        for (let k = 0; k < step; k++) stage.frame?.({}, 1 / 30);
        model.updateMatrixWorld(true);
        const front = asWorn(cloth);
        const hem = new THREE.Box3().setFromObject(front).min.y;
        const legs = skins.filter(isLegs).map(asWorn);
        const ray = new THREE.Raycaster();
        const ahead = new THREE.Vector3(0, 0, -1);
        // The hem itself lifts with the knee behind it.
        for (let y = hem + 0.11; y < 1; y += 0.035)
          for (let x = -0.09; x <= 0.091; x += 0.03) {
            ray.set(new THREE.Vector3(x, y, 1.5), ahead);
            asked++;
            const leg = ray.intersectObjects(legs)[0];
            const over = ray.intersectObject(front)[0];
            if (!over || (leg && over.distance > leg.distance)) {
              seen++;
              where.push(
                [x, y - hem, over ? over.distance - leg.distance : 9]
                  .map((n) => n.toFixed(3))
                  .join(' ')
              );
            }
          }
      }
      expect(asked, id).toBeGreaterThan(20);
      expect(seen, `${id} ${walking ? 'walking' : 'standing'}: ${seen} of ${asked}, ${where}`).toBe(
        0
      );
      unmount();
    }
  },
  120_000
);

it('hands the renderer the same attributes as the coat and apron before', () => {
  for (const [id, name] of [
    ['mill-quality', 'quality-authored-lab-coat'],
    ['village-baker', 'baker-authored-apron'],
  ]) {
    const read = () => {
      const { skins, unmount } = meet(id);
      const { attributes } = skins.find((m) => m.name === name)!.geometry;
      const out = Object.entries(attributes)
        .map(([key, a]) => `${key} ${a.array.constructor.name} ${a.itemSize}`)
        .sort();
      unmount();
      return out;
    };
    const now = read();
    stage.on.delete('C7');
    const before = read();
    stage.on.add('C7');
    expect(now, id).toEqual(before);
  }
}, 60_000);

it('dresses the courier for the road and leaves everybody’s work and guards alone', () => {
  for (const { id, role } of COMMUNITY_ROSTER) {
    const now = getWorkerAppearance(role, '#597665', id);
    stage.on.delete('C7');
    const old = getWorkerAppearance(role, '#597665', id);
    stage.on.add('C7');
    for (const key of ['tool', 'workAction', 'build', 'bodyScale', 'heightScale'] as const)
      expect(now[key], `${id} ${key}`).toEqual(old[key]);
    if (id !== 'village-courier')
      for (const key of [
        'hasHardHat',
        'hasSafetyGlasses',
        'hasHearingProtection',
        'hasVest',
      ] as const)
        expect(now[key], `${id} ${key}`).toBe(old[key]);
  }
  const courier = getWorkerAppearance(roleOf('village-courier'), '#597665', 'village-courier');
  expect([courier.hasHardHat, courier.hasHearingProtection]).toEqual([false, false]);
});
