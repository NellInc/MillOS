import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { COMMUNITY_ROSTER } from '../../simulation/communityLife';

const stage = vi.hoisted(() => ({
  on: true,
  frame: null as null | ((state: unknown, delta: number) => void),
  assets: {} as Record<string, unknown>,
  model: null as unknown,
}));
vi.mock('../../runtime/artSwitches', async (real) => ({
  ...(await real<object>()),
  artOn: (id: string) => id === 'C8' && stage.on,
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
import { applyWorkerBuild, buildPoint, WORKER_BUILDS } from './workerBuild';
import { CAST } from './workerCast';
import { getWorkerAppearance, type WorkerAppearance, type WorkerMotionState } from './workerTypes';

const BODIES = ['masculine', 'feminine'] as const;
const OTHERS: Record<string, string> = {
  'gallery--1': 'Operator',
  'gallery-1': 'Operator',
  'route-42-driver': 'Passenger',
  'meadow-post': 'Passenger',
  'meadow-traveller': 'Passenger',
  'daily-loaf': 'Baker',
  'millbrook-grain': 'Passenger',
  'south-grain': 'Passenger',
};
const everybody: (readonly [string, string])[] = [
  ...COMMUNITY_ROSTER.map((p) => [p.id, p.role] as const),
  ...Object.entries(OTHERS),
];
const look = (id: string, on = true) => {
  stage.on = on;
  const role = everybody.find(([who]) => who === id)![1];
  const appearance = getWorkerAppearance(role, '#597665', id);
  stage.on = true;
  return appearance;
};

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
    stage.assets[body] = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
  }
}, 60_000);
afterEach(cleanup);

/** One of the cast as the game makes them, standing still. */
function meet(id: string, change: Partial<WorkerAppearance> = {}) {
  const motion: WorkerMotionState = {
    activity: 'idle',
    groundSpeed: 0,
    seated: false,
    phase: 0.4,
    enabled: true,
  };
  const view = render(<WorkerModel appearance={{ ...look(id), ...change }} motion={motion} />);
  const model = stage.model as THREE.Group;
  model.updateMatrixWorld(true);
  const skins: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh);
  });
  return { ...view, model, motion, skins };
}

describe('the cast list', () => {
  it('has a look for each of the 34, and nobody else', () => {
    expect(everybody).toHaveLength(34);
    expect(Object.keys(CAST).sort()).toEqual(everybody.map(([id]) => id).sort());
    for (const [id] of everybody) expect(WORKER_BUILDS, id).toContain(look(id).build);
  });

  it('leaves everybody as they were while it is off', () => {
    for (const [id] of everybody) {
      const old = look(id, false);
      for (const key of ['build', 'stoop', 'beard', 'coatColor'])
        expect(old).not.toHaveProperty(key);
    }
  });

  it('takes nobody out of their protective kit, their work or their seat', () => {
    const seated = new Set([
      ...COMMUNITY_ROSTER.filter((p) => p.mobility === 'wheelchair').map((p) => p.id),
      'mill-forklift-shipping',
      'mill-forklift-receiving',
      ...Object.keys(OTHERS).filter((id) => id !== 'daily-loaf'),
    ]);
    for (const [id] of everybody) {
      const now = look(id),
        old = look(id, false);
      for (const key of [
        'tool',
        'workAction',
        'hatColor',
        'hasHardHat',
        'hasSafetyGlasses',
        'hasHearingProtection',
        'hasGloves',
        'hasVest',
        'hasToolBelt',
        'hasRadio',
        'coachRole',
        ...(seated.has(id) ? (['heightScale', 'bodyScale', 'bodyType', 'stoop'] as const) : []),
      ] as const)
        expect(now[key], `${id} ${key}`).toEqual(old[key]);
    }
  });
});

describe.each(BODIES)('eight figures on the %s rig', (body) => {
  const parts = () => {
    const { scene } = stage.assets[body] as { scene: THREE.Group };
    const out: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && /Body|Legs/.test(o.parent?.name ?? ''))
        out.push(o as THREE.SkinnedMesh);
    });
    return out;
  };

  it('never fold the body over, and leave hands, boots and head alone', () => {
    const at = new THREE.Vector3(),
      moved = new THREE.Vector3(),
      ways = [0, 1, 2].map(() => new THREE.Vector3());
    const h = 0.0004;
    for (const build of WORKER_BUILDS)
      for (const mesh of parts()) {
        const p = mesh.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i += 3) {
          buildPoint(build, body, moved.copy(at.fromBufferAttribute(p, i)));
          const still = at.y > 1.605 || at.y < 0.26 || Math.abs(at.x) > 0.55;
          if (still) expect(moved.distanceTo(at)).toBeLessThan(1e-6);
          ways.forEach((way, k) => {
            way.copy(at).setComponent(k, at.getComponent(k) + h);
            buildPoint(build, body, way).sub(moved).divideScalar(h);
          });
          // Positive volume means cloth over skin before is cloth over skin after.
          expect(
            ways[0].dot(ways[1].cross(ways[2])),
            `${build} at ${at.toArray()}`
          ).toBeGreaterThan(0.2);
        }
      }
  });

  it('keep the weights and give back unit normals', () => {
    const mesh = parts()[0];
    const g = mesh.geometry.clone();
    expect(applyWorkerBuild(g, mesh.bindMatrix, 'stout', body)).toBe(true);
    const list = (from: THREE.BufferGeometry, name: string) => {
      const a = from.getAttribute(name);
      return Array.from({ length: a.count * 4 }, (_, i) => a.getComponent(i >> 2, i & 3));
    };
    for (const name of ['skinIndex', 'skinWeight'])
      expect(list(g, name)).toEqual(list(mesh.geometry, name));
    const n = new THREE.Vector3(),
      normal = g.getAttribute('normal');
    for (let i = 0; i < normal.count; i++)
      expect(n.fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 3);
    expect(applyWorkerBuild(g, new THREE.Matrix4().makeScale(2, 2, 2), 'stout', body)).toBe(false);
  });
});

it('grows each beard on its own face, carried by the head alone and in no new draw', () => {
  for (const id of ['mill-operator-west', 'mill-operator-east', 'mill-west-round']) {
    const { skins, model, unmount } = meet(id);
    const whiskers = skins.find((m) => m.geometry.name.startsWith('worker-beard-'))!;
    expect(whiskers, id).toBeDefined();
    expect((whiskers.material as THREE.Material).name).toMatch(/^Moustache/);
    const head = whiskers.skeleton.bones.indexOf(model.getObjectByName('Head') as THREE.Bone);
    const { skinIndex, skinWeight, position } = whiskers.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      expect([skinIndex.getX(i), skinWeight.getX(i)]).toEqual([head, 1]);
      expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true);
    }
    unmount();
  }
}, 60_000);

it('hangs a coat outside the trousers of whoever wears one', () => {
  for (const id of ['mill-operator-west', 'mill-quality', 'mill-quality-bench']) {
    const { skins, unmount } = meet(id);
    const coat = skins.find((m) => m.geometry.userData.labCoatFit)!;
    const { hem } = coat.geometry.userData.labCoatFit;
    const cloth = new THREE.Mesh(
      coat.geometry,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    );
    const ray = new THREE.Raycaster();
    let inside = 0,
      asked = 0;
    for (const mesh of skins.filter((m) => /Worker_Legs/.test(m.parent?.name ?? ''))) {
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i += 5) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        if (v.y < hem + 0.01 || v.y > 1.05) continue;
        const from = new THREE.Vector3(0, v.y, 0.05),
          out = v.clone().sub(from);
        ray.set(from, out.clone().normalize());
        const hit = ray.intersectObject(cloth).at(-1);
        asked++;
        if (hit && hit.distance >= out.length()) inside++;
      }
    }
    expect(asked, id).toBeGreaterThan(40);
    expect(inside / asked, id).toBe(1);
    unmount();
  }
}, 60_000);

it('keeps the short sleeve and the arm inside the sleeve of the coat', () => {
  for (const id of ['mill-operator-west', 'mill-quality', 'mill-quality-bench']) {
    const { skins, unmount } = meet(id);
    const coat = skins.find((m) => m.geometry.userData.labCoatFit)!;
    const cloth = new THREE.Mesh(
      coat.geometry,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    );
    const ray = new THREE.Raycaster();
    let outside = 0,
      asked = 0;
    // Every sleeve faces out: one wound inside out goes dark where it meets the shirt.
    const at = coat.geometry.getAttribute('position'),
      faces = coat.geometry.getAttribute('normal');
    let inward = 0;
    for (let i = 0; i < coat.geometry.userData.labCoatFit.tailStart; i++) {
      const s = Math.abs(at.getX(i));
      if (
        s < 0.56 &&
        (at.getY(i) - 1.436) * faces.getY(i) + (at.getZ(i) - 0.07) * faces.getZ(i) < 0
      )
        inward++;
    }
    expect(inward, id).toBe(0);
    // The far copy is the coat and what it covers in one.
    const worn = skins.filter(
      (m) => m !== coat && m.parent?.name === 'Worker_Body' && !/distant/.test(String(m.name))
    );
    for (const mesh of worn) {
      const p = mesh.geometry.getAttribute('position');
      for (const i of new Set(Array.from(mesh.geometry.index!.array))) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        if (v.y < 1.3 || Math.abs(v.x) < 0.21 || Math.abs(v.x) > 0.55) continue;
        const from = new THREE.Vector3(v.x, 1.436, 0.075),
          out = v.clone().sub(from);
        if (out.length() < 0.01) continue;
        ray.set(from, out.clone().normalize());
        const hit = ray.intersectObject(cloth).at(-1);
        asked++;
        if (!hit || hit.distance < out.length()) outside++;
      }
    }
    expect(asked, id).toBeGreaterThan(8);
    expect(outside / asked, id).toBe(0);
    unmount();
  }
}, 60_000);

/** Which way a bone faces, in the model's own frame. */
const turnOf = (model: THREE.Object3D, name: string) => {
  model.updateMatrixWorld(true);
  const own = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  return own.multiply(model.getObjectByName(name)!.getWorldQuaternion(new THREE.Quaternion()));
};

it('puts a stoop on over the clip and takes it off again: forward, and no further with time', () => {
  const { stoop } = look('mill-operator-west');
  expect(stoop).toBeGreaterThan(0.1);
  const [bent, straight] = [stoop, 0].map((as) => {
    const { model, unmount } = meet('mill-operator-west', { stoop: as });
    const seen: THREE.Quaternion[] = [];
    for (let i = 1; i <= 120; i++) {
      stage.frame?.({}, 1 / 60);
      if (i === 1 || i === 120) seen.push(turnOf(model, 'Chest'));
    }
    unmount();
    return seen;
  });
  bent.forEach((chest, i) => {
    const forward = chest.multiply(straight[i].invert());
    expect(2 * Math.asin(forward.x * Math.sign(forward.w))).toBeCloseTo(stoop!, 2);
  });
}, 60_000);

it('lowers a back onto a seat and up again without a jerk, stooped or straight', () => {
  for (const change of [{}, { stoop: 0 }]) {
    const { model, motion, unmount } = meet('mill-operator-west', change);
    motion.activity = 'break';
    for (let i = 0; i < 60; i++) stage.frame?.({}, 1 / 60);
    const way = 66;
    let last = [turnOf(model, 'Chest'), turnOf(model, 'Head')];
    for (let i = 0; i <= 2 * way + 6; i++) {
      // Down, a moment in the seat, up, and on their feet.
      const amount = THREE.MathUtils.smoothstep(Math.min(i, 2 * way + 3 - i), 0, way);
      motion.seated = i <= 2 * way + 3;
      motion.seat = motion.seated ? { amount, support: 1, x: 0, z: 0, yaw: 0 } : undefined;
      stage.frame?.({}, 1 / 60);
      const now = [turnOf(model, 'Chest'), turnOf(model, 'Head')];
      now.forEach((turn, k) =>
        expect(
          THREE.MathUtils.radToDeg(turn.angleTo(last[k])),
          `${['chest', 'head'][k]}, frame ${i}, ${amount.toFixed(3)} seated`
        ).toBeLessThan(3)
      );
      last = now;
    }
    unmount();
  }
}, 60_000);
