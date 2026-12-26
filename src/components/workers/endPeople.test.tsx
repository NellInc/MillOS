import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

const stage = vi.hoisted(() => ({
  on: true,
  assets: {} as Record<string, unknown>,
  model: null as unknown,
}));
vi.mock('../../runtime/artSwitches', async (real) => ({
  ...(await real<object>()),
  artOn: (id: string) =>
    id === 'C6' || id === 'C7' || id === 'C8' || (id === 'endPeople' && stage.on),
}));
vi.mock('@react-three/fiber', () => ({
  useFrame: () => {},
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
import { getWorkerAppearance } from './workerTypes';
import { endPeople, wornCloth } from './endPeople';
import { scalpHair, type HeadRoom } from './face/faceHair';
import { FACES, MOODS, shapeOf } from './face/faceLooks';
import { createHeadForm, REST } from './face/headForm';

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

const coatOf = (id: string, on: boolean) => {
  stage.on = on;
  const appearance = getWorkerAppearance('Operator', '#597665', id);
  const motion = {
    activity: 'idle' as const,
    groundSpeed: 0,
    seated: false,
    phase: 0,
    enabled: true,
  };
  const view = render(<WorkerModel appearance={appearance} motion={motion} />);
  let coat: THREE.Mesh | undefined;
  (stage.model as THREE.Group).traverse((o) => {
    if (o.name === 'quality-authored-lab-coat') coat = o as THREE.Mesh;
  });
  const geometry = coat!.geometry.clone();
  geometry.userData = coat!.geometry.userData;
  view.unmount();
  return geometry;
};

it('gives a long coat a second shape to sit in, close over the hips and as many points as the first', () => {
  const coat = coatOf('mill-operator-west', true);
  const sat = coat.userData.seatedCoat as Float32Array;
  const stands = coat.getAttribute('position').array;
  expect(sat.length).toBe(stands.length);
  expect([...sat, ...stands].every(Number.isFinite)).toBe(true);
  let widest = 0,
    standing = 0,
    above = 0;
  coat.computeBoundingBox();
  const middle = 1.0;
  for (let i = 0; i < sat.length; i += 3) {
    if (stands[i + 1] > middle) {
      above = Math.max(above, Math.hypot(sat[i] - stands[i], sat[i + 2] - stands[i + 2]));
      continue;
    }
    widest = Math.max(widest, Math.abs(sat[i]));
    standing = Math.max(standing, Math.abs(stands[i]));
  }
  expect(widest).toBeLessThan(standing);
  expect(above).toBeLessThan(0.05);
});

it('leaves the coat of before as it was while the look is off', () => {
  const old = coatOf('mill-operator-west', false);
  expect(old.userData.seatedCoat).toBeUndefined();
  expect(coatOf('mill-operator-west', true).index!.count).toBeLessThan(old.index!.count * 1.6);
});

const SKIN = [3, 0.5, 0.2] as const;
const hairOf = (id: string, body: 'masculine' | 'feminine', on: boolean, room?: HeadRoom) => {
  stage.on = on;
  const look = FACES[id];
  const form = createHeadForm(body, shapeOf(look), { ...REST, ...MOODS[look.mood].mouth });
  const hair = scalpHair(form, look.cut, room, false, [...SKIN]);
  stage.on = true;
  return { hair, plain: scalpHair(form, look.cut, room) };
};

// Waits with the look itself: `hair` in endPeople.ts.
it.runIf(endPeople('hair'))(
  'combs a head one way from root to end: nowhere do its locks fold back on themselves',
  () => {
    /** How much of the head has locks lying three times too broad: where the comb turns round. */
    const folded = ({
      near,
      uv,
      position,
    }: {
      near: number[];
      uv: number[];
      position: number[];
    }) => {
      const at = (i: number) => new THREE.Vector3().fromArray(position, i * 3);
      let all = 0,
        flat = 0;
      for (let i = 0; i < near.length; i += 3) {
        const [a, b, c] = near.slice(i, i + 3);
        const e = at(b).sub(at(a)),
          f = at(c).sub(at(a)),
          n = e.clone().cross(f);
        const area = n.length();
        if (area < 1e-3 || at(a).y < 40 || at(a).y > 170) continue;
        n.divideScalar(area);
        const [u, v] = [b, c].map((k) => uv[k * 2 + 1] - uv[a * 2 + 1]);
        const across =
          f.cross(n).multiplyScalar(u).add(n.cross(e).multiplyScalar(v)).length() / area;
        all += area;
        if (across * 43 < 0.33) flat += area;
      }
      return flat / all;
    };
    for (const [id, body, most] of [
      ['village-shopkeeper', 'masculine', 0.01],
      ['village-hall-officer', 'masculine', 0.01],
      ['mill-packing-quiet', 'masculine', 0.01],
      ['mill-supervisor', 'masculine', 0.035],
      ['village-neighbour', 'feminine', 0.03],
    ] as const) {
      const { hair } = hairOf(id, body, true);
      expect([...hair.uv, ...hair.position].every(Number.isFinite), id).toBe(true);
      expect(folded(hair), id).toBeLessThan(most);
    }
    // The tousled cut of before, by the same measure: a third of the head.
    expect(folded(hairOf('mill-packing-quiet', 'masculine', true).plain)).toBeGreaterThan(0.3);
  }
);

it('leaves no bare band between the hair at the back of a head and the rim of a helmet', () => {
  const room = { top: 152, side: 95, back: 113 };
  const highest = (hair: { near: number[]; position: number[] }) =>
    Math.max(
      ...hair.near
        .filter((i) => hair.position[i * 3 + 2] < -70)
        .map((i) => hair.position[i * 3 + 1])
    );
  for (const id of ['mill-operator-west', 'mill-supervisor', 'mill-operator-east']) {
    const { hair, plain } = hairOf(id, 'masculine', true, room);
    expect(highest(hair), id).toBeGreaterThan(135);
    expect(highest(plain), id).toBeLessThan(110);
  }
});

it('leaves the hair of before as it was while the look is off', () => {
  const { hair, plain } = hairOf('village-hall-officer', 'masculine', false);
  expect(hair).toEqual(plain);
});

it('keeps the hue of a dark coat and only its darkness has a floor', () => {
  expect(wornCloth('#c08a2e')).toBe('#c08a2e');
  const before = new THREE.Color('#33414f'),
    after = new THREE.Color(wornCloth('#33414f'));
  expect(after.b).toBeGreaterThan(before.b);
  expect(after.b / after.r).toBeCloseTo(before.b / before.r, 1);
});
