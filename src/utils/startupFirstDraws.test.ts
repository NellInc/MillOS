import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStartupFirstDraws } from './startupFirstDraws';

type Program = { getAttributes: () => Record<string, unknown> };
const program = (...names: string[]): Program => ({
  getAttributes: () => Object.fromEntries(names.map((name) => [name, {}])),
});

const linked = new Map<THREE.Material, Program[]>();
let signalled = true;
let now = 0;
const gl = {
  SYNC_STATUS: 1,
  SIGNALED: 2,
  SYNC_GPU_COMMANDS_COMPLETE: 3,
  fenceSync: vi.fn(() => ({})),
  getSyncParameter: vi.fn(() => (signalled ? 2 : 0)),
  deleteSync: vi.fn(),
  flush: vi.fn(),
};
/** What each step drew, and how the renderer stood while it did. */
let steps: { names: string[]; lights: string[]; state: Record<string, unknown> }[] = [];
let bound: THREE.WebGLRenderTarget | null = null;
const shadowMap = { enabled: false, type: THREE.PCFShadowMap, autoUpdate: true, needsUpdate: true };
const renderer = {
  shadowMap,
  capabilities: { reversedDepthBuffer: false },
  initRenderTarget: vi.fn(),
  autoClear: true,
  getContext: () => gl,
  properties: {
    get: (material: THREE.Material) => ({
      programs: new Map(linked.get(material)?.map((item, index) => [String(index), item])),
    }),
  },
  getRenderTarget: () => bound,
  getActiveCubeFace: () => 2,
  getActiveMipmapLevel: () => 3,
  setRenderTarget: vi.fn((next: THREE.WebGLRenderTarget | null) => {
    bound = next;
  }),
  render: vi.fn((scene: THREE.Scene, eye: THREE.Camera) => {
    const names: string[] = [];
    const lights: string[] = [];
    scene.traverseVisible((object) => {
      if (!object.layers.test(eye.layers)) return;
      if ((object as THREE.Light).isLight) lights.push(object.name);
      else names.push(object.name);
    });
    steps.push({
      names,
      lights,
      state: {
        target: bound,
        scissor: bound?.scissor.toArray(),
        scissorTest: bound?.scissorTest,
        shadows: shadowMap.autoUpdate || shadowMap.needsUpdate,
        clears: renderer.autoClear,
        matrices: scene.matrixWorldAutoUpdate,
      },
    });
  }),
};

let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let target: THREE.WebGLRenderTarget;
const box: THREE.BufferGeometry = new THREE.BoxGeometry();
const none: ReadonlySet<unknown> = new Set();

function add(name: string, material: THREE.Material, own: Program[], geometry = box): THREE.Mesh {
  linked.set(material, own);
  const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(geometry, material);
  mesh.name = name;
  scene.add(mesh);
  return mesh;
}
const start = () => {
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  return createStartupFirstDraws({
    renderer: renderer as unknown as THREE.WebGLRenderer,
    scene,
    camera,
    target,
  });
};
const drawn = () => steps.flatMap((step) => step.names);

beforeEach(() => {
  linked.clear();
  steps = [];
  signalled = true;
  now = 0;
  bound = null;
  shadowMap.enabled = false;
  shadowMap.autoUpdate = shadowMap.needsUpdate = renderer.autoClear = true;
  vi.clearAllMocks();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 10;
  target = new THREE.WebGLRenderTarget(64, 48);
  const sun = new THREE.DirectionalLight();
  sun.name = 'sun';
  scene.add(sun);
});

describe('first draws while the rest still links', () => {
  it('draws a thing once its programs have linked, and one for each kind', () => {
    const slow = program('position');
    const plain = program('position', 'normal');
    const paint = new THREE.MeshStandardMaterial();
    add('wall', paint, [plain]);
    add('same kind', paint, [plain]);
    add('same program, other blending', new THREE.MeshStandardMaterial({ transparent: true }), [
      plain,
    ]);
    add('still linking', new THREE.MeshStandardMaterial(), [slow]);
    const draws = start();

    for (let i = 0; i < 4; i++) draws.step(new Set([slow]));
    expect(drawn()).toEqual(['wall', 'same program, other blending']);
    expect(draws.left).toBe(1);

    draws.step(none);
    draws.step(none);
    expect(drawn()).toEqual(['wall', 'same program, other blending', 'still linking']);
    expect([draws.drawn, draws.left]).toEqual([3, 0]);
  });

  it('draws a program again for another vertex layout, if it reads what differs', () => {
    const own = program('position', 'uv');
    const paint = new THREE.MeshStandardMaterial();
    const packed = new THREE.BoxGeometry();
    packed.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(48), 2, true));
    const unread = new THREE.BoxGeometry();
    unread.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72), 3));
    add('floats', paint, [own]);
    add('packed', paint, [own], packed);
    add('an attribute it never reads', paint, [own], unread);
    const draws = start();
    draws.step(none);
    draws.step(none);
    expect(drawn()).toEqual(['floats', 'packed']);
  });

  it('leaves out what the opening view does not show', () => {
    const own = program('position');
    add('behind', new THREE.MeshStandardMaterial(), [own]).position.z = 40;
    add('hidden', new THREE.MeshStandardMaterial(), [own]).visible = false;
    add('other layer', new THREE.MeshStandardMaterial(), [own]).layers.set(4);
    add('never culled', new THREE.MeshStandardMaterial(), [own]).position.z = 40;
    scene.getObjectByName('never culled')!.frustumCulled = false;
    const draws = start();
    draws.step(none);
    expect(drawn()).toEqual(['never culled']);
  });

  it('leaves out what does more than draw', () => {
    const own = program('position');
    add('mirror', new THREE.MeshStandardMaterial(), [own]).onBeforeRender = () => undefined;
    add(
      'glass in two passes',
      new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide }),
      [own]
    );
    add('nothing to draw', new THREE.MeshStandardMaterial(), [own], new THREE.BufferGeometry());
    const batch = new THREE.BatchedMesh(1, 8, 12, new THREE.MeshStandardMaterial());
    linked.set(batch.material as THREE.Material, [own]);
    scene.add(batch);
    const draws = start();
    draws.step(none);
    expect(steps).toEqual([]);
    expect(draws.left).toBe(0);
    batch.dispose();
  });

  it('draws with the lights, into one pixel, and leaves everything as it was', () => {
    const own = program('position');
    const wall = add('wall', new THREE.MeshStandardMaterial(), [own]);
    target.scissor.set(5, 6, 7, 8);
    const held = new THREE.WebGLRenderTarget(4, 4);
    bound = held;
    const sun = scene.getObjectByName('sun')!;
    const draws = start();
    draws.step(none);

    expect(steps).toEqual([
      {
        names: ['wall'],
        lights: ['sun'],
        state: {
          target,
          scissor: [0, 0, 1, 1],
          scissorTest: true,
          shadows: false,
          clears: false,
          matrices: false,
        },
      },
    ]);
    expect([wall.layers.mask, sun.layers.mask, wall.frustumCulled]).toEqual([1, 1, true]);
    expect(target.scissor.toArray()).toEqual([5, 6, 7, 8]);
    expect(target.scissorTest).toBe(false);
    expect([shadowMap.autoUpdate, shadowMap.needsUpdate, renderer.autoClear]).toEqual([
      true,
      true,
      true,
    ]);
    expect(scene.matrixWorldAutoUpdate).toBe(true);
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(held, 2, 3);
  });

  it('supplies comparison textures for the first PCF draw without claiming the real maps', () => {
    shadowMap.enabled = true;
    const sun = scene.getObjectByName('sun') as THREE.DirectionalLight;
    const bulb = new THREE.PointLight();
    const ready = new THREE.SpotLight();
    const existing = new THREE.WebGLRenderTarget(32, 32);
    ready.shadow.map = existing;
    sun.castShadow = bulb.castShadow = ready.castShadow = true;
    scene.add(bulb, ready);
    add('wall', new THREE.MeshStandardMaterial(), [program('position')]);
    const disposed = vi.fn();
    renderer.render.mockImplementationOnce(() => {
      expect(sun.shadow.map?.depthTexture?.compareFunction).toBe(THREE.LessEqualCompare);
      expect(bulb.shadow.map?.depthTexture).toBeInstanceOf(THREE.CubeDepthTexture);
      expect(ready.shadow.map).toBe(existing);
      for (const light of [sun, bulb]) {
        expect(renderer.initRenderTarget).toHaveBeenCalledWith(light.shadow.map);
        light.shadow.map?.addEventListener('dispose', disposed);
      }
      throw new Error('context lost');
    });
    const draws = start();
    expect(() => draws.step(none)).toThrow('context lost');
    expect(sun.shadow.map).toBeNull();
    expect(bulb.shadow.map).toBeNull();
    expect(ready.shadow.map).toBe(existing);
    draws.dispose();
    expect(disposed).toHaveBeenCalledTimes(2);
    existing.dispose();
  });

  it('puts everything back when a draw fails', () => {
    const wall = add('wall', new THREE.MeshStandardMaterial(), [program('position')]);
    renderer.render.mockImplementationOnce(() => {
      throw new Error('context lost');
    });
    const draws = start();
    expect(() => draws.step(none)).toThrow('context lost');
    expect([wall.layers.mask, wall.frustumCulled]).toEqual([1, true]);
    expect([shadowMap.autoUpdate, renderer.autoClear, scene.matrixWorldAutoUpdate]).toEqual([
      true,
      true,
      true,
    ]);
    expect(bound).toBeNull();
  });

  it('waits until the graphics process is through with a step, and sizes the next by it', () => {
    for (let i = 0; i < 40; i++)
      add(`kind ${i}`, new THREE.MeshStandardMaterial(), [program('position')]);
    const draws = start();
    draws.step(none);
    signalled = false;
    now = 60;
    draws.step(none);
    expect(steps.map((step) => step.names.length)).toEqual([2]);
    signalled = true;
    now = 125;
    draws.step(none); // Two took 125 ms, so four fill 250.
    now = 125 + 2000;
    draws.step(none); // Four took 2 s, so the next is one alone.
    expect(steps.map((step) => step.names.length)).toEqual([2, 4, 1]);
    expect(gl.deleteSync).toHaveBeenCalledTimes(2);
    draws.dispose();
    expect(gl.deleteSync).toHaveBeenCalledTimes(3);
    draws.step(none);
    expect(steps).toHaveLength(3);
  });

  it('draws nothing under other lights than it was asked for', () => {
    add('wall', new THREE.MeshStandardMaterial(), [program('position')]);
    const draws = start();
    const lamp = new THREE.PointLight();
    scene.add(lamp);
    draws.step(none);
    expect(steps).toEqual([]);
    lamp.visible = false;
    draws.step(none);
    expect(drawn()).toEqual(['wall']);
  });
});
