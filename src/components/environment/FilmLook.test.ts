import { afterEach, expect, it } from 'vitest';
import { EffectPass } from 'postprocessing';
import {
  DepthTexture,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  ShaderMaterial,
  Texture,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { adoptEnvironmentMap, releaseEnvironmentMap } from './SceneEnvironmentIBL';
import { sampleAtmosphere, type AtmosphereWeather } from '../../simulation/atmosphere';
import {
  GRAPHICS_PRESETS,
  isPostProcessingActive,
  sanitizeGraphicsSettings,
} from '../../stores/graphicsStore';
import {
  ContactDetailEffect,
  FilmicGradeEffect,
  LampGlowEffect,
  TourLensEffect,
  syncComposerDepth,
  updateFilmLight,
} from './FilmLook';
import {
  cueMillShot,
  exposeMillShot,
  MILL_SHOTS,
  SHOT_SECONDS,
  tourFocus,
  tourShutter,
  useMillTour,
} from '../millTourPath';

afterEach(() => cueMillShot(-1, false));

it('tracks the mill sky through a paused shot, weather changes and a clock rewind', () => {
  cueMillShot(1, false, 4);
  const grade = new FilmicGradeEffect();
  const glow = new LampGlowEffect();
  const pass = new EffectPass(new PerspectiveCamera(), glow, grade);
  pass.recompile();
  const balance = grade.uniforms.get('filmBalance')!;
  const material = pass.fullscreenMaterial as ShaderMaterial;
  expect(Object.values(material.uniforms)).toContain(balance);
  expect(Object.values(material.uniforms)).toContain(glow.uniforms.get('intensity'));
  const at = (hour: number, weather: AtmosphereWeather = 'clear') => {
    updateFilmLight(sampleAtmosphere(1, hour, weather));
    const { x: blue, z: amber } = balance.value as Vector3;
    return { blue, amber, glow: glow.intensity };
  };
  const dawn = at(6.5);
  const noon = at(12);
  const sunset = at(17.5);
  const night = at(22);
  expect(noon.amber).toBe(0);
  expect(dawn.amber).toBeGreaterThan(0);
  expect(sunset.amber).toBeGreaterThan(dawn.amber);
  expect(night.amber).toBe(0);
  expect(night.blue).toBeGreaterThan(noon.blue);
  expect(night.glow).toBeGreaterThan(sunset.glow);
  expect(sunset.glow).toBeGreaterThan(noon.glow);
  expect(at(17.5, 'rain').amber).toBe(0);
  expect(at(12, 'storm').blue).toBe(noon.blue);
  expect(at(0)).toEqual(at(24));
  expect(at(12)).toEqual(noon);
  expect(useMillTour.getState()).toMatchObject({ shot: 1, playing: false, start: 4 });
  pass.dispose();
});

it('reallocates MSAA targets once when the last depth reader leaves', () => {
  const input = new WebGLRenderTarget(4, 4, { samples: 4 });
  const output = input.clone();
  const depth = new DepthTexture(4, 4);
  let disposals = 0;
  for (const target of [input, output]) target.addEventListener('dispose', () => disposals++);
  let owner = syncComposerDepth(null, input, output);
  input.depthTexture = depth;
  owner = syncComposerDepth(owner, input, output);
  owner = syncComposerDepth(owner, input, output);
  expect(disposals).toBe(0);
  input.depthTexture = null;
  owner = syncComposerDepth(owner, input, output);
  expect(disposals).toBe(2);
  expect(syncComposerDepth(owner, input, output)).toBeNull();
  expect(disposals).toBe(2);
  depth.dispose();
});

it('protects local brass from a later sky refresh and releases it back to the rig', () => {
  const sky = new Texture();
  const local = new Texture();
  const material = new MeshStandardMaterial({ metalness: 1, envMap: local });
  const mesh = new Mesh(undefined, material);
  material.defines = { ...material.defines, MILLOS_HALL_PROBE: 1 };
  expect(adoptEnvironmentMap(mesh, sky)).toBe(0);
  expect(material.envMap).toBe(local);
  delete material.defines.MILLOS_HALL_PROBE;
  expect(adoptEnvironmentMap(mesh, sky)).toBe(1);
  expect(material.envMap).toBe(sky);
  releaseEnvironmentMap(mesh, sky);
  mesh.geometry.dispose();
  material.dispose();
  sky.dispose();
  local.dispose();
});

it('keeps existing presets and old saves intact and mounts the composer only for screen effects', () => {
  for (const key of [
    'enableFilmicGrade',
    'enableHallReflections',
    'enableLampGlow',
    'enableContactDetail',
  ] as const) {
    for (const preset of Object.values(GRAPHICS_PRESETS)) expect(preset[key]).toBe(false);
    expect(sanitizeGraphicsSettings({ quality: 'medium' })[key]).toBe(false);
    expect(sanitizeGraphicsSettings({ [key]: true })[key]).toBe(true);
    expect(isPostProcessingActive({ ...GRAPHICS_PRESETS.low, [key]: true })).toBe(
      key !== 'enableHallReflections'
    );
  }
});

it('assembles depth, glow, shutter and grade with live camera uniforms', () => {
  const camera = new PerspectiveCamera(38, 16 / 9, 0.25, 500);
  const contact = new ContactDetailEffect();
  contact.camera = camera;
  contact.update();
  const pass = new EffectPass(
    camera,
    new TourLensEffect(),
    contact,
    new LampGlowEffect(),
    new FilmicGradeEffect()
  );
  pass.recompile();
  const material = pass.fullscreenMaterial as ShaderMaterial;
  const values = Object.values(material.uniforms).map((uniform) => uniform.value);
  expect(values).toContain(camera.projectionMatrixInverse);
  expect(values).toContain(tourShutter);
  expect(pass.needsDepthTexture).toBe(true);
  pass.dispose();
});

it('holds focus and produces a stationary shutter on cuts, pauses and repeated poses', () => {
  const camera = new PerspectiveCamera(45, 16 / 9, 0.5, 500);
  const identity = new Matrix4();
  const travel = () =>
    Math.max(...tourShutter.elements.map((v, i) => Math.abs(v - identity.elements[i])));
  MILL_SHOTS.forEach(({ view }, i) => {
    exposeMillShot(camera, i, 0, true);
    expect(travel()).toBeLessThan(1e-8);
    const start = camera.position.clone();
    exposeMillShot(camera, i, SHOT_SECONDS / 2, true);
    expect(travel()).toBeGreaterThan(0.00001);
    const middle = camera.position.clone();
    const focalPoint = new Vector3().fromArray(view.target);
    expect(tourFocus.value).toBeCloseTo(middle.distanceTo(focalPoint));
    expect(focalPoint.project(camera).lengthSq()).toBeLessThan(1);
    exposeMillShot(camera, i, SHOT_SECONDS, false);
    expect(camera.position.distanceTo(start)).toBeGreaterThan(1);
    exposeMillShot(camera, i, SHOT_SECONDS / 2, false);
    expect(camera.position.equals(middle)).toBe(true);
    expect(travel()).toBeLessThan(1e-8);
  });
});

it('steps through reduced-motion views without autoplay and stops after the final view', () => {
  cueMillShot(2, false);
  expect(useMillTour.getState()).toMatchObject({ shot: 2, playing: false });
  cueMillShot(MILL_SHOTS.length, true);
  expect(useMillTour.getState()).toMatchObject({ shot: -1, playing: false });
});
