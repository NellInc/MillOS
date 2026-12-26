import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { RenderPass } from 'postprocessing';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import {
  GRAPHICS_PRESETS,
  sanitizeGraphicsSettings,
  useGraphicsStore,
} from '../../stores/graphicsStore';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useUIStore } from '../../stores/uiStore';
import { useRideStore } from '../camera/rideStore';
import { cueMillShot } from '../millTourPath';
import { createTemporalRenderPass, shutterFraction, temporalExtent } from './TemporalRenderPass';

const defaults = useGraphicsStore.getState().graphics;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  cueMillShot(-1, false);
  useGraphicsStore.setState({ graphics: defaults });
  useUIStore.setState({ fpsMode: false });
  useForkliftDriveStore.setState({ drivenId: null });
  useRideStore.setState({ riding: null });
});

it('keeps the shutter opt-in on every tier and ignores malformed preferences', () => {
  for (const preset of Object.values(GRAPHICS_PRESETS)) expect(preset.enableMotionBlur).toBe(false);
  expect(sanitizeGraphicsSettings({ enableMotionBlur: true }).enableMotionBlur).toBe(true);
  expect(sanitizeGraphicsSettings({ enableMotionBlur: 'true' }).enableMotionBlur).toBe(false);
});

it('bounds exposure by both elapsed time and half a frame', () => {
  expect(shutterFraction(1 / 120)).toBe(0.5);
  expect(shutterFraction(1 / 60)).toBe(0.5);
  expect(shutterFraction(1 / 30)).toBe(0.25);
  for (const delta of [0, -0.1, 0.15, Infinity, NaN]) expect(shutterFraction(delta)).toBe(0);
});

it('exposes only uninterrupted gameplay, leaving the history sharp', () => {
  const preference = { matches: false };
  vi.stubGlobal('matchMedia', () => preference);
  const camera = new THREE.PerspectiveCamera(55, 2, 0.4, 500);
  const pass = createTemporalRenderPass(new THREE.Scene(), camera);
  const target = new THREE.WebGLRenderTarget(160, 80);
  const graphics = { ...defaults, enableTemporalAA: true, enableMotionBlur: true };
  useGraphicsStore.setState({ graphics });
  const shutters: number[] = [];
  vi.spyOn(RenderPass.prototype, 'render').mockImplementation(() => {});
  vi.spyOn(FullScreenQuad.prototype, 'render').mockImplementation(function (this: FullScreenQuad) {
    const uniforms = (this.material as THREE.ShaderMaterial).uniforms;
    if (uniforms.result) shutters.push(uniforms.shutter.value);
    else expect(uniforms.shutter).toBeUndefined();
  });
  const renderer = { setRenderTarget: vi.fn() } as unknown as THREE.WebGLRenderer;
  const draw = () => pass.render(renderer, target, null, 1 / 60);
  draw();
  draw();
  camera.position.x = 5;
  draw();
  target.setSize(200, 100);
  draw();
  preference.matches = true;
  draw();
  preference.matches = false;
  cueMillShot(0, true);
  draw();
  cueMillShot(-1, false);
  useGraphicsStore.setState({ graphics: { ...graphics, enablePhotoMode: true } });
  draw();
  useGraphicsStore.setState({ graphics });
  draw();
  expect(shutters).toEqual([0, 0.5, 0, 0, 0, 0, 0, 0.5]);
  pass.dispose();
  target.dispose();
});

it('keeps its history while a ride brings the near distance in, but not through a change of lens', () => {
  const camera = new THREE.PerspectiveCamera(55, 2, 0.8, 960);
  const pass = createTemporalRenderPass(new THREE.Scene(), camera);
  const target = new THREE.WebGLRenderTarget(160, 80);
  useGraphicsStore.setState({ graphics: { ...defaults, enableTemporalAA: true } });
  const kept: boolean[] = [];
  vi.spyOn(RenderPass.prototype, 'render').mockImplementation(() => {});
  vi.spyOn(FullScreenQuad.prototype, 'render').mockImplementation(function (this: FullScreenQuad) {
    const { valid, inverseClip, previousClip } = (this.material as THREE.ShaderMaterial).uniforms;
    if (!valid) return;
    kept.push(valid.value);
    if (!valid.value) return;
    // The camera stands still, so whatever it sees was in the same place a frame ago.
    const now = new THREE.Vector3(0.6, -0.3, -4).project(camera);
    const before = now.clone().applyMatrix4(inverseClip.value).applyMatrix4(previousClip.value);
    expect(Math.hypot(before.x - now.x, before.y - now.y)).toBeLessThan(1e-6);
  });
  const renderer = { setRenderTarget: vi.fn() } as unknown as THREE.WebGLRenderer;
  const draw = (lens: { near?: number; fov?: number } = {}) => {
    Object.assign(camera, lens).updateProjectionMatrix();
    pass.render(renderer, target, null, 1 / 60);
  };
  draw();
  draw();
  draw({ near: 0.6 });
  draw({ near: 0.2 });
  draw({ fov: 40 });
  draw({ near: 0.8 });
  expect(kept).toEqual([false, true, true, true, false, true]);
  pass.dispose();
  target.dispose();
});

it('knows where a cab that carries the eye was a picture ago, and forgets it when the eye is moved', () => {
  const scene = new THREE.Scene();
  const cab = new THREE.Group();
  cab.name = 'forklift-1';
  cab.add(new THREE.Mesh());
  scene.add(cab);
  const camera = new THREE.PerspectiveCamera(75, 2, 0.12, 960);
  const pass = createTemporalRenderPass(scene, camera);
  const target = new THREE.WebGLRenderTarget(160, 80);
  useGraphicsStore.setState({
    graphics: { ...defaults, enableTemporalAA: true, enableMotionBlur: true },
  });
  const knob = new THREE.Vector3(0.3, 1.1, 0.4);
  const boxes: number[] = [];
  const seen: THREE.Vector2[] = [];
  vi.spyOn(RenderPass.prototype, 'render').mockImplementation(() => {});
  vi.spyOn(FullScreenQuad.prototype, 'render').mockImplementation(function (this: FullScreenQuad) {
    const { parts, partNow, partLast, reach } = (this.material as THREE.ShaderMaterial).uniforms;
    boxes.push(parts.value);
    if (!parts.value) return;
    // As the shaders do it: from the world to the cab's own axes, and from there to the last picture.
    const world = knob.clone().applyMatrix4(cab.matrixWorld);
    expect(world.distanceTo(reach.value)).toBeLessThan(reach.value.w);
    const last = new THREE.Vector4(world.x, world.y, world.z, 1)
      .applyMatrix4(partNow.value[0])
      .applyMatrix4(partLast.value[0]);
    seen.push(new THREE.Vector2(last.x / last.w, last.y / last.w));
  });
  const renderer = { setRenderTarget: vi.fn() } as unknown as THREE.WebGLRenderer;
  const places: THREE.Vector3[] = [];
  const draw = (along: number, turn: number, look: number) => {
    cab.position.set(0, 0, along);
    cab.rotation.y = turn;
    cab.updateMatrixWorld();
    camera.position.set(0, 1.6, -0.54).applyMatrix4(cab.matrixWorld);
    camera.rotation.set(-0.3, turn + Math.PI + look, 0, 'YXZ');
    camera.updateMatrixWorld();
    places.push(knob.clone().applyMatrix4(cab.matrixWorld).project(camera));
    pass.render(renderer, target, null, 1 / 60);
  };
  draw(0, 0, 0);
  useUIStore.setState({ fpsMode: true });
  useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
  draw(0.04, 0.01, 0.01);
  draw(0.08, 0.02, 0.03);
  draw(0.12, 0.03, 0.06);
  // Twice for each picture: the smoothing asks, and the shutter.
  expect(boxes).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  [places[1], places[1], places[2], places[2]].forEach((was, i) =>
    expect(seen[i].distanceTo(new THREE.Vector2(was.x, was.y))).toBeLessThan(1e-6)
  );
  // Put somewhere else, and then out of the cab: nothing goes along.
  draw(40, 0.03, 0.06);
  useForkliftDriveStore.setState({ drivenId: null });
  draw(40.04, 0.03, 0.06);
  expect(boxes.slice(8)).toEqual([0, 0, 0, 0]);
  pass.dispose();
  target.dispose();
});

it('leaves out what is not drawn now', () => {
  const scene = new THREE.Scene();
  const [engine, van] = ['railway-engine', 'railway-goods-van'].map((name) => {
    const group = new THREE.Group();
    group.name = name;
    group.add(new THREE.Mesh(new THREE.BoxGeometry()));
    scene.add(group);
    return group;
  });
  van.children[0].visible = false;
  engine.position.set(300, 0, 200);
  const pass = createTemporalRenderPass(scene, new THREE.PerspectiveCamera(75, 2, 0.12, 960));
  const target = new THREE.WebGLRenderTarget(160, 80);
  useGraphicsStore.setState({ graphics: { ...defaults, enableTemporalAA: true } });
  useRideStore.setState({ riding: 'railway-engine' });
  const told: [number, number][] = [];
  vi.spyOn(RenderPass.prototype, 'render').mockImplementation(() => {});
  vi.spyOn(FullScreenQuad.prototype, 'render').mockImplementation(function (this: FullScreenQuad) {
    const { parts, reach } = (this.material as THREE.ShaderMaterial).uniforms;
    told.push([parts.value, reach.value.w]);
  });
  const renderer = { setRenderTarget: vi.fn() } as unknown as THREE.WebGLRenderer;
  for (let picture = 0; picture < 2; picture += 1) pass.render(renderer, target, null, 1 / 60);
  const [parts, reach] = told[told.length - 1];
  expect(parts).toBe(1);
  // One box about the engine, whose cube is a metre wide, and as tall as whoever stands on it.
  expect(reach).toBeLessThan(5);
  pass.dispose();
  target.dispose();
});

it('renders at native or reduced size, without zero-sized targets', () => {
  expect(temporalExtent(100, false)).toBe(100);
  expect(temporalExtent(100, true)).toBe(75);
  expect(temporalExtent(1, true)).toBe(1);
});

it('restores both camera matrices even if the jittered render throws', () => {
  const camera = new THREE.PerspectiveCamera(50, 1.7, 0.4, 500);
  const projection = camera.projectionMatrix.clone();
  const inverse = camera.projectionMatrixInverse.clone();
  const pass = createTemporalRenderPass(new THREE.Scene(), camera);
  const target = new THREE.WebGLRenderTarget(200, 120);
  useGraphicsStore.setState({
    graphics: { ...defaults, enableTemporalAA: true, enableTemporalUpscale: true },
  });
  vi.spyOn(RenderPass.prototype, 'render').mockImplementation((_renderer, actual) => {
    expect(actual?.width).toBe(150);
    expect(actual?.height).toBe(90);
    expect(camera.projectionMatrix.equals(projection)).toBe(false);
    throw new Error('scene failed');
  });
  expect(() => pass.render({} as THREE.WebGLRenderer, target, null, 0.016)).toThrow('scene failed');
  expect(camera.projectionMatrix.equals(projection)).toBe(true);
  expect(camera.projectionMatrixInverse.equals(inverse)).toBe(true);
  pass.dispose();
  target.dispose();
});
