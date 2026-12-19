import { readFileSync } from 'node:fs';
import * as ts from 'typescript';
import * as THREE from 'three';
import { WebGLRenderLists } from 'three/src/renderers/webgl/WebGLRenderLists.js';
import { describe, expect, it, vi } from 'vitest';
import { reuseBeautyTransforms } from './transparencyTransforms';

// Execute the installed dependency's real method, rather than copying its
// visibility/target contract. Native WebGL controls separately prove rendering.
const source = ts.createSourceFile(
  'N8AOPostPass.js',
  readFileSync('node_modules/n8ao/src/N8AOPostPass.js', 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.JS
);
const declaration = source.statements.find(
  (node): node is ts.ClassDeclaration =>
    ts.isClassDeclaration(node) && node.name?.text === 'N8AOPostPass'
);
const method = declaration?.members.find(
  (node): node is ts.MethodDeclaration =>
    ts.isMethodDeclaration(node) && node.name.getText(source) === 'renderTransparency'
);
if (!method?.body) throw new Error('Installed N8AO transparency contract changed');
const nativeTransparency = new Function(
  'THREE',
  'DepthType',
  `return function(renderer) ${method.body.getText(source)}`
)(THREE, { Reverse: Symbol('reverse') }) as (renderer: THREE.WebGLRenderer) => void;

function fixture() {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera();
  const make = (name: string, transparent: boolean, depthWrite: boolean) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ transparent, depthWrite })
    );
    mesh.name = name;
    scene.add(mesh);
    return mesh;
  };
  const opaque = make('opaque', false, true),
    overlay = make('overlay', true, false),
    pane = make('pane', true, true);
  const hidden = new THREE.Group();
  hidden.visible = false;
  scene.add(hidden);
  const hiddenMesh = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({ transparent: true })
  );
  hidden.add(hiddenMesh);
  const pass = {
    scene,
    camera,
    needsDepthTexture: true,
    configuration: { depthBufferType: Symbol('default') },
    depthTexture: new THREE.DepthTexture(16, 16),
    transparencyRenderTargetDWFalse: new THREE.WebGLRenderTarget(16, 16),
    transparencyRenderTargetDWTrue: new THREE.WebGLRenderTarget(16, 16),
    depthCopyPass: {
      material: {
        uniforms: { depthTexture: { value: null }, reverseDepthBuffer: { value: false } },
      },
      render: vi.fn(),
    },
    renderTransparency: nativeTransparency,
  };
  const draws: Array<{ objects: string[]; position: number[]; camera: number[] }> = [];
  const renderer = {
    autoClearDepth: true,
    getClearColor: (target: THREE.Color) => target.set('#123456'),
    getClearAlpha: () => 0.7,
    setClearColor: vi.fn(),
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    render: (s: THREE.Scene, c: THREE.Camera) => {
      if (s.matrixWorldAutoUpdate) s.updateMatrixWorld();
      if (c.parent === null && c.matrixWorldAutoUpdate) c.updateMatrixWorld();
      const objects: string[] = [];
      s.traverseVisible((o) => {
        if (o instanceof THREE.Mesh) objects.push(o.name);
      });
      draws.push({
        objects,
        position: [...pane.matrixWorld.elements],
        camera: [...c.matrixWorld.elements],
      });
    },
  };
  return {
    scene,
    camera,
    opaque,
    overlay,
    pane,
    hidden,
    hiddenMesh,
    pass,
    draws,
    renderer: renderer as unknown as THREE.WebGLRenderer,
  };
}

describe('N8AO same-frame beauty transform reuse', () => {
  it('keeps both actual transparency renders, target copies and visibility without repeating transforms', () => {
    const f = fixture();
    f.scene.updateMatrixWorld();
    f.camera.updateMatrixWorld();
    const sceneUpdates = vi.spyOn(f.scene, 'updateMatrixWorld'),
      cameraUpdates = vi.spyOn(f.camera, 'updateMatrixWorld');
    const release = reuseBeautyTransforms(f.pass);
    f.pass.renderTransparency(f.renderer);
    expect(f.draws.map((row) => row.objects)).toEqual([['overlay'], ['pane']]);
    expect(f.pass.depthCopyPass.render).toHaveBeenCalledTimes(2);
    expect(sceneUpdates).not.toHaveBeenCalled();
    expect(cameraUpdates).not.toHaveBeenCalled();
    expect(f.scene.matrixWorldAutoUpdate).toBe(true);
    expect(f.camera.matrixWorldAutoUpdate).toBe(true);
    expect([
      f.opaque.visible,
      f.overlay.visible,
      f.pane.visible,
      f.hidden.visible,
      f.hiddenMesh.visible,
    ]).toEqual([true, true, true, false, true]);
    expect(f.renderer.autoClearDepth).toBe(true);
    release();
  });

  it('uses each new beauty pose and camera, with no next-frame transform cache', () => {
    const f = fixture();
    reuseBeautyTransforms(f.pass);
    for (const x of [2, 5]) {
      f.pane.position.x = x;
      f.camera.position.x = -x;
      // Real RenderPass prepares these before N8AOPostPass in every frame.
      f.scene.updateMatrixWorld();
      f.camera.updateMatrixWorld();
      f.pass.renderTransparency(f.renderer);
      expect(f.draws.at(-1)?.position[12]).toBe(x);
      expect(f.draws.at(-1)?.camera[12]).toBe(-x);
    }
    expect(f.draws).toHaveLength(4);
  });

  it('restores both original auto-update flags when the pass throws', () => {
    const f = fixture();
    f.scene.matrixWorldAutoUpdate = false;
    f.pass.renderTransparency = () => {
      expect(f.scene.matrixWorldAutoUpdate).toBe(false);
      expect(f.camera.matrixWorldAutoUpdate).toBe(false);
      throw new Error('render failed');
    };
    reuseBeautyTransforms(f.pass);
    expect(() => f.pass.renderTransparency(f.renderer)).toThrow('render failed');
    expect(f.scene.matrixWorldAutoUpdate).toBe(false);
    expect(f.camera.matrixWorldAutoUpdate).toBe(true);
  });

  it('restores its method on detach and never overwrites a subsequent owner', () => {
    const f = fixture(),
      original = f.pass.renderTransparency,
      release = reuseBeautyTransforms(f.pass);
    expect(f.pass.renderTransparency).not.toBe(original);
    release();
    expect(f.pass.renderTransparency).toBe(original);
    const nextRelease = reuseBeautyTransforms(f.pass),
      laterOwner = vi.fn();
    f.pass.renderTransparency = laterOwner;
    nextRelease();
    expect(f.pass.renderTransparency).toBe(laterOwner);
  });

  it('declines standalone/unrecognised passes that lack the prepared beauty-depth contract', () => {
    const f = fixture();
    f.pass.needsDepthTexture = false;
    const original = f.pass.renderTransparency;
    reuseBeautyTransforms(f.pass)();
    expect(f.pass.renderTransparency).toBe(original);
    expect(() => reuseBeautyTransforms(null)()).not.toThrow();
  });
});

it('matches native High masks including nested and dual-pass glass with one visible traversal', () => {
  const f = fixture();
  Object.assign(f.renderer, { capabilities: { reversedDepthBuffer: false } });
  f.pane.userData.cannotReceiveAO = true;
  const child = f.overlay.clone();
  child.name = 'behind opaque parent';
  f.opaque.add(child);
  const paint = f.overlay.clone();
  paint.userData.treatAsOpaque = true;
  paint.name = 'paint';
  f.scene.add(paint);
  f.pass.renderTransparency(f.renderer);
  const expected = f.draws.splice(0);
  const walk = vi.spyOn(f.scene, 'traverse');
  reuseBeautyTransforms(f.pass);
  f.pass.renderTransparency(f.renderer);
  expect(walk).not.toHaveBeenCalled();
  expect(f.draws).toEqual(expected);
  expect(f.pass.depthCopyPass.render).toHaveBeenCalledTimes(4);
  f.pass.depthCopyPass.render.mockImplementationOnce(() => {
    throw Error('copy failed');
  });
  expect(() => f.pass.renderTransparency(f.renderer)).toThrow('copy failed');
  expect(
    f.opaque.visible && f.pane.visible && f.overlay.visible && paint.visible && child.visible
  ).toBe(true);
  expect(f.hidden.visible).toBe(false);
  expect(f.renderer.autoClearDepth).toBe(true);
});

it('prunes whole opaque islands from High masks and reopens them for a moving pane', () => {
  const f = fixture();
  Object.assign(f.renderer, { capabilities: { reversedDepthBuffer: false } });
  const island = new THREE.Group();
  const room = new THREE.Group();
  f.scene.add(island, room);
  room.add(new THREE.PointLight());
  for (let i = 0; i < 120; i++) island.add(f.opaque.clone());
  const visited = vi.spyOn(island.children[0], 'traverseVisible');
  const release = reuseBeautyTransforms(f.pass);
  f.pass.renderTransparency(f.renderer);
  expect(visited).not.toHaveBeenCalled();
  expect(island.visible).toBe(true);
  island.add(f.pane);
  f.pass.renderTransparency(f.renderer);
  expect(f.draws.map((d) => d.objects)).toEqual([['overlay'], ['pane'], ['overlay'], ['pane']]);
  expect(island.children.every((o) => o.visible)).toBe(true);
  release();
});

it('keeps opaque descendants masked when Three reopens a live LOD level', () => {
  const f = fixture();
  Object.assign(f.renderer, { capabilities: { reversedDepthBuffer: false } });
  const lod = new THREE.LOD();
  const near = new THREE.Group(),
    far = new THREE.Group();
  near.add(f.opaque.clone());
  far.add(f.opaque.clone());
  lod.addLevel(near, 0).addLevel(far, 12);
  f.scene.add(lod);
  lod.update(f.camera);
  const draw = f.renderer.render;
  f.renderer.render = (scene, camera) => {
    lod.update(camera);
    draw(scene, camera);
  };
  f.pass.renderTransparency(f.renderer);
  const expected = f.draws.splice(0);
  const release = reuseBeautyTransforms(f.pass);
  f.pass.renderTransparency(f.renderer);
  expect(f.draws).toEqual(expected);
  expect(near.visible).toBe(true);
  expect(far.visible).toBe(false);
  release();
});

it('uses constant coverage only for plain panes and restores both material owners after a failed mask', () => {
  const f = fixture();
  Object.assign(f.renderer, { capabilities: { reversedDepthBuffer: false } });
  const source = f.overlay.material;
  source.opacity = 0.27;
  const pane = f.pane.material;
  pane.onBeforeCompile = () => {};
  const release = reuseBeautyTransforms(f.pass);
  let observed: THREE.Material | undefined;
  f.renderer.render = () => {
    observed = f.overlay.material;
    expect(observed).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(observed.opacity).toBe(0.27);
    expect(observed.depthWrite).toBe(false);
    expect(f.pane.material).toBe(pane);
    throw new Error('mask interrupted');
  };
  expect(() => f.pass.renderTransparency(f.renderer)).toThrow('mask interrupted');
  expect(f.overlay.material).toBe(source);
  const dispose = vi.spyOn(observed!, 'dispose');
  release();
  expect(dispose).toHaveBeenCalledOnce();
});

it.each([false, true])(
  'replays only the beauty-visible mask stream and restores the full world (throw=%s)',
  (interrupt) => {
    const f = fixture();
    const sun = new THREE.DirectionalLight();
    const masked = f.overlay.clone();
    masked.name = 'under opaque parent';
    f.opaque.add(masked);
    const outside = f.overlay.clone();
    outside.name = 'outside frustum';
    f.scene.add(sun, outside);
    const originalChildren = f.scene.children;
    const shadowMap = { autoUpdate: true, needsUpdate: true };
    // Exercise Three's real recycled render slots. Its r186 push takes a
    // camera after the group for reversed depth, absent from the typings.
    const renderLists = new WebGLRenderLists();
    const list = renderLists.get(f.scene, 0);
    const finish = list.finish;
    const push = list.push as (...args: unknown[]) => void;
    for (const mesh of [f.opaque, f.overlay, f.pane, masked])
      push(mesh, mesh.geometry, mesh.material, 4, 0.73, null, f.camera);
    list.finish();
    const originalPane = f.pane.material;
    const draws: string[][] = [];
    Object.assign(f.renderer, {
      capabilities: { reversedDepthBuffer: false },
      renderLists,
      shadowMap,
      render() {
        expect(f.scene.children).toEqual([sun]);
        expect(shadowMap).toEqual({ autoUpdate: false, needsUpdate: false });
        list.init();
        list.finish();
        expect(f.scene.children).toBe(originalChildren);
        draws.push(list.transparent.map((item) => item.object.name));
        expect(list.transparent[0].groupOrder).toBe(4);
        expect(list.transparent[0].material).toBeInstanceOf(THREE.MeshBasicMaterial);
        if (interrupt && draws.length === 2) throw new Error('mask interrupted');
      },
    });
    const release = reuseBeautyTransforms(f.pass);
    const draw = () => f.pass.renderTransparency(f.renderer);
    if (interrupt) expect(draw).toThrow('mask interrupted');
    else draw();
    expect(draws).toEqual([['overlay'], ['pane']]);
    expect(shadowMap).toEqual({ autoUpdate: true, needsUpdate: true });
    expect(f.scene.children).toBe(originalChildren);
    expect(f.pane.material).toBe(originalPane);
    expect(list.finish).toBe(finish);
    release();
  }
);
