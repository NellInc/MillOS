/** Art entry H1 in the controller: the planned way when it is on, the old one when it is not. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { setVisualTerm } from '../runtime/visualTerms';
import { CAMERA_PRESETS, CameraController, useCameraStore } from './CameraController';

const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  frame: null as ((state: unknown, delta: number) => void) | null,
  reduced: false,
  kept: 0,
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: {}, clock: { elapsedTime: 0 } }),
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    rig.frame = callback;
  },
}));
vi.mock('./camera/viewDissolve', () => ({
  dissolveView: (_gl: unknown, _now: unknown, atCut: () => void) => {
    rig.kept += 1;
    atCut();
  },
}));
vi.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => rig.reduced }));

beforeEach(() => {
  rig.reduced = false;
  rig.kept = 0;
});
afterEach(() => {
  cleanup();
  setVisualTerm('artH1', 0);
  useCameraStore.setState({
    activePreset: null,
    targetPosition: null,
    targetLookAt: null,
    isAnimating: false,
  });
});

/** Goes from one numbered view to another; gives every place the camera was, and how long it took. */
function travel(from: number, to: number) {
  const camera = (rig.camera = new THREE.PerspectiveCamera());
  camera.position.set(...CAMERA_PRESETS[from].position);
  const target = new THREE.Vector3(...CAMERA_PRESETS[from].target);
  render(createElement(CameraController, { orbitControlsRef: { current: { target } as never } }));
  act(() => useCameraStore.getState().setPreset(to));
  const way: THREE.Vector3[] = [];
  while (useCameraStore.getState().isAnimating && way.length < 600) {
    act(() => rig.frame?.({}, 1 / 60));
    way.push(camera.position.clone());
  }
  expect(camera.position.toArray()).toEqual(CAMERA_PRESETS[to].position);
  expect(target.toArray()).toEqual(CAMERA_PRESETS[to].target);
  return { way, seconds: way.length / 60 };
}
const inHall = (p: THREE.Vector3) => Math.abs(p.x) < 40 && Math.abs(p.z) < 50 && p.y < 22;

it('goes straight from dock to dock, through the hall, while H1 is off', () => {
  setVisualTerm('artH1', 0);
  const { way, seconds } = travel(6, 5);
  expect(way.some(inHall)).toBe(true);
  expect(seconds).toBeCloseTo(0.9, 1);
  expect(rig.kept).toBe(0);
});

it('fades from dock to dock, and flies the longer over the yard, with H1 on', () => {
  setVisualTerm('artH1', 1);
  expect(travel(6, 5).way.some(inHall)).toBe(false);
  expect(rig.kept).toBe(1);
  cleanup();
  const { seconds } = travel(0, 1);
  expect(rig.kept).toBe(1);
  expect(seconds).toBeGreaterThan(2);
});

it('still cuts straight across for reduced motion with H1 on', () => {
  setVisualTerm('artH1', 1);
  rig.reduced = true;
  expect(travel(6, 5).seconds).toBeLessThan(0.05);
  expect(rig.kept).toBe(0);
});
