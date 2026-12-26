import { expect, it, vi } from 'vitest';
import * as T from 'three';
import { applyBatchWorldSurface } from '../../utils/worldSurface';
import { createWorkerBodyLod } from '../workers/workerBodyLod';
import { collectStaticBatchCandidates, createStaticMeshBatches } from './StaticMeshBatch';
import { batchLightBlocks, installCasterCache, pageStaticMerge } from './passBatches';

it('submits compact finish groups together without changing any triangle or finish', () => {
  const root = new T.Group();
  const materials = [0.1, 0.25, 0.5, 0.7].map(
    (roughness) => new T.MeshStandardMaterial({ roughness, metalness: 0.15 })
  );
  const box = new T.BoxGeometry();
  for (const [j, material] of materials.entries()) {
    for (let i = 0; i < 6; i++) {
      const part = new T.Mesh(box, material);
      part.position.set(i + 1, 2, j + 1);
      root.add(part);
    }
  }
  const batches = createStaticMeshBatches(
    root,
    collectStaticBatchCandidates(root),
    'fixtures',
    2,
    applyBatchWorldSurface
  );
  expect(batches).toHaveLength(1);
  const g = batches[0].mesh.geometry;
  expect(g.index!.count).toBe(24 * 36);
  for (let i = 0; i < g.index!.count; i++) {
    const part = Math.floor(i / 36);
    const v = g.index!.getX(i);
    const k = box.index!.getX(i % 36);
    expect(v).toBe(part * 24 + k);
    expect(g.attributes.position.getX(v)).toBe(box.attributes.position.getX(k) + (part % 6) + 1);
    expect(g.attributes.millFinish.getX(v)).toBe(
      Math.fround(materials[Math.floor(part / 6)].roughness)
    );
    expect(g.attributes.millFinish.getY(v)).toBe(Math.fround(0.15));
  }
  batches[0].releaseControl?.();
  g.dispose();
});

it('leaves a hidden end of a shadow packet as it is, folds a hidden middle and falls back for changed vertices', () => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight(),
    eye = new T.PerspectiveCamera();
  sun.position.set(0, 0, 5);
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 100).projectionMatrix
  );
  const walls = [-2, 0, 2].map((x) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([x, 0, -4, x + 1, 0, -4, x, 1, -4], 3));
    g.setIndex(Array.from({ length: 128 }, () => [0, 2, 1]).flat());
    const wall = new T.Mesh(g);
    wall.castShadow = true;
    wall.userData.staticBatch = true;
    scene.add(wall);
    pageStaticMerge(wall);
    return wall;
  });
  scene.add(sun, sun.target);
  scene.updateMatrixWorld();
  const source = walls[0].geometry;
  let range = { start: 0, count: 0 },
    version = 0,
    sent: { start: number; count: number }[] = [];
  const renderer = {
    info: { programs: [] },
    xr: { isPresenting: false },
    shadowMap: {
      enabled: true,
      autoUpdate: true,
      type: T.PCFShadowMap,
      render() {
        const packet = scene.getObjectByName('architecture-depth') as T.Mesh;
        expect(packet.intersectsFrustum(frustum)).toBe(true);
        const { index, drawRange } = packet.geometry;
        expect(index!.array).toBeInstanceOf(Uint16Array);
        range = { ...drawRange };
        version = index!.version;
        // As three does once it has sent them.
        sent = [...index!.updateRanges];
        index!.clearUpdateRanges();
      },
    },
  } as unknown as T.WebGLRenderer;
  const release = installCasterCache(renderer),
    lights = batchLightBlocks(renderer);
  const draw = () => renderer.shadowMap.render([sun], scene, eye);
  try {
    lights.update(eye);
    draw();
    const whole = { start: 0, count: 3 * 384 };
    expect(range).toEqual(whole);
    const first = version;
    walls[2].visible = false;
    draw();
    expect(range).toEqual({ start: 0, count: 2 * 384 });
    walls[2].visible = true;
    draw();
    expect(range).toEqual(whole);
    expect(version).toBe(first);
    for (const visible of [false, true]) {
      walls[1].visible = visible;
      draw();
      expect(range).toEqual(whole);
      expect(sent).toEqual([{ start: 384, count: 384 }]);
    }
    expect(version).toBe(first + 2);
    source.attributes.position.setX(0, 42);
    source.attributes.position.needsUpdate = true;
    draw();
    expect(range).toEqual({ start: 384, count: 2 * 384 });
    expect(version).toBe(first + 2);
    expect(walls[0].castShadow).toBe(true);
  } finally {
    release();
    lights.dispose();
    for (const wall of walls) wall.geometry.dispose();
  }
});

it('shares only byte-identical distant bodies, never poses, and releases the last owner', () => {
  const camera = new T.PerspectiveCamera();
  function person(colour: number) {
    const root = new T.Group(),
      bone = new T.Bone(),
      skin = new T.Skeleton([bone]);
    root.add(bone);
    for (let i = 0; i < 3; i++) {
      const g = new T.BoxGeometry();
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(96), 4));
      g.setAttribute(
        'skinWeight',
        new T.Float32BufferAttribute(
          new Float32Array(96).map((_, k) => (k % 4 === 0 ? 1 : 0)),
          4
        )
      );
      const part = new T.SkinnedMesh(g, new T.MeshStandardMaterial({ color: colour }));
      part.bind(skin, new T.Matrix4());
      root.add(part);
    }
    const body = createWorkerBodyLod(root)!;
    body.update(camera, 20000);
    return body;
  }
  const a = person(0x445566),
    b = person(0x445566),
    c = person(0x445567);
  const shared = a.meshes[0].geometry;
  const disposed = vi.fn();
  shared.addEventListener('dispose', disposed);
  expect(b.meshes[0].geometry).toBe(shared);
  expect(c.meshes[0].geometry).not.toBe(shared);
  expect(a.meshes[0].skeleton).not.toBe(b.meshes[0].skeleton);
  a.update(camera, 1);
  expect(a.meshes[0].visible).toBe(false);
  expect(b.meshes[0].visible).toBe(true);
  a.dispose();
  expect(disposed).not.toHaveBeenCalled();
  b.dispose();
  expect(disposed).toHaveBeenCalledOnce();
  c.dispose();
});
