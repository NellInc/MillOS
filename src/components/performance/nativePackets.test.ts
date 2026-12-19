import { expect, it, vi } from 'vitest';
import * as T from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import { installCasterCache, pageStaticMerge } from './passBatches';
import { staticSunAtlas } from './staticSunAtlas';
import { createWorkerBodyLod } from '../workers/workerBodyLod';

it.each([0, 2, 4])('submits ordered gaps in one native command for %i byte indices', (bytes) => {
  const g = new T.BufferGeometry(),
    values: number[] = [],
    indices: number[] = [];
  for (const x of [0, 30, 0, 30, 0]) {
    for (let i = 0; i < 512; i++) {
      const first = values.length / 3;
      values.push(x, 0, -5, x + 1, 0, -5, x, 1, -5);
      indices.push(first, first + 1, first + 2);
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(values, 3));
  if (bytes)
    g.setIndex(
      new T.BufferAttribute(bytes === 2 ? new Uint16Array(indices) : new Uint32Array(indices), 1)
    );
  const m = new T.Mesh(g, new T.MeshStandardMaterial()),
    camera = new T.PerspectiveCamera(60, 1, 0.1, 10),
    scene = new T.Scene();
  m.userData.staticBatch = true;
  pageStaticMerge(m);
  const native = { multiDrawArraysWEBGL: vi.fn(), multiDrawElementsWEBGL: vi.fn() };
  const gl = { TRIANGLES: 4, UNSIGNED_INT: 5125, UNSIGNED_SHORT: 5123, getExtension: () => native };
  const bind = vi.fn(() => expect(g.drawRange.count).toBe(0));
  const renderer = {
    shadowMap: {},
    extensions: { has: () => true },
    xr: { isPresenting: false },
    getContext: () => gl,
    renderBufferDirect: bind,
    info: { render: { calls: 0, triangles: 0 } },
  } as unknown as T.WebGLRenderer;
  const stop = installCasterCache(renderer);
  try {
    setVisualTerm('routeMultiDraw', 1);
    m.onBeforeRender(renderer, scene, camera, g, m.material, new T.Group());
    renderer.renderBufferDirect(camera, scene, g, m.material, m);
    const [args] = (bytes ? native.multiDrawElementsWEBGL : native.multiDrawArraysWEBGL).mock.calls;
    expect(args.at(-1)).toEqual(3);
    expect(Array.from(args[bytes ? 4 : 1]).slice(0, 3)).toEqual([
      0,
      3072 * (bytes || 1),
      6144 * (bytes || 1),
    ]);
    expect(Array.from(args[bytes ? 1 : 3]).slice(0, 3)).toEqual([1536, 1536, 1536]);
    expect(renderer.info.render.triangles).toBe(1536);
    expect(bind).toHaveBeenCalledOnce();
    expect(g.drawRange).toEqual({ start: 0, count: Infinity });
  } finally {
    setVisualTerm('routeMultiDraw', 0);
    stop();
    g.dispose();
    m.material.dispose();
  }
});

it('restores only static depth, invalidates on camera or stream changes and recovers an interrupted hit', () => {
  const scene = new T.Scene(),
    light = new T.DirectionalLight(),
    eye = new T.PerspectiveCamera();
  const g = new T.BoxGeometry(),
    wall = new T.Mesh(g),
    actor = new T.Mesh();
  wall.name = 'architecture-depth';
  g.setDrawRange(0, 36);
  scene.add(actor, wall);
  const target = new T.WebGLRenderTarget(128, 128, {
    depthTexture: new T.DepthTexture(128, 128, T.UnsignedIntType),
  });
  light.shadow.map = target;
  const copy = vi.fn();
  const renderer = {
    domElement: new EventTarget(),
    shadowMap: { type: T.PCFShadowMap },
    clippingPlanes: [],
    xr: { isPresenting: false },
    getRenderTarget: () => target,
    setRenderTarget: vi.fn(),
    initRenderTarget: vi.fn(),
    copyTextureToTexture: copy,
  } as unknown as T.WebGLRenderer;
  const atlas = staticSunAtlas(renderer);
  const draw = (interrupt = false) => {
    atlas.begin(scene, light, [wall]);
    try {
      expect(scene.children[0]).toBe(wall);
      wall.onBeforeShadow(
        renderer,
        scene,
        eye,
        light.shadow.camera,
        g,
        wall.material,
        new T.Group()
      );
      const n = g.drawRange.count;
      if (!interrupt)
        wall.onAfterShadow(
          renderer,
          scene,
          eye,
          light.shadow.camera,
          g,
          wall.material,
          new T.Group()
        );
      return n;
    } finally {
      atlas.end();
    }
  };
  setVisualTerm('staticSunAtlas', 1);
  try {
    expect(draw()).toBe(36);
    expect(copy).not.toHaveBeenCalled();
    expect(draw()).toBe(36);
    expect(copy.mock.calls[0][0]).toBe(target.depthTexture);
    expect(draw(true)).toBe(0);
    expect(copy.mock.calls[1][1]).toBe(target.depthTexture);
    expect(g.drawRange.count).toBe(36);
    light.shadow.camera.matrixWorldInverse.elements[12] += 0.00001;
    expect(draw()).toBe(36);
    expect(draw()).toBe(36);
    expect(draw()).toBe(0);
    g.index!.needsUpdate = true;
    expect(draw()).toBe(36);
    expect(draw()).toBe(36);
    renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
    expect(draw()).toBe(36);
  } finally {
    setVisualTerm('staticSunAtlas', 0);
    atlas.dispose();
    target.dispose();
    g.dispose();
  }
});

it('retains common skin buffers for different coats until their last owner leaves', () => {
  const camera = new T.PerspectiveCamera();
  const dress = (color: number) => {
    const model = new T.Group(),
      bone = new T.Bone(),
      skeleton = new T.Skeleton([bone]);
    model.add(bone);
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
      const m = new T.SkinnedMesh(g, new T.MeshStandardMaterial({ color }));
      m.bind(skeleton, new T.Matrix4());
      model.add(m);
    }
    const lod = createWorkerBodyLod(model)!;
    lod.update(camera, 20000);
    return lod;
  };
  const a = dress(0xaa2244),
    b = dress(0x115533);
  const g = a.meshes[0].geometry,
    h = b.meshes[0].geometry;
  const index = g.index;
  expect(h.index).toBe(index);
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight'])
    expect(h.attributes[name]).toBe(g.attributes[name]);
  expect(h.attributes.color).not.toBe(g.attributes.color);
  expect(b.meshes[0].skeleton).not.toBe(a.meshes[0].skeleton);
  a.dispose();
  expect(h.index).toBe(index);
  expect(h.attributes.position.count).toBe(72);
  b.dispose();
});
