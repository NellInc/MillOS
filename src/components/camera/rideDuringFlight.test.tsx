/** Art entries H1 and H3: a ride asked for in the very frame in which a flight changes over. */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import { CAMERA_PRESETS, CameraController, useCameraStore } from '../CameraController';
import { Ride } from './Ride';
import { letGo, rideAlong, useRideStore } from './rideStore';

const rig = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  frames: new Set<(state: unknown, delta: number) => void>(),
  after: new Set<() => void>(),
}));
vi.mock('@react-three/fiber', async () => {
  const { useEffect } = await import('react');
  return {
    useThree: (pick?: (s: unknown) => unknown) => (pick ? pick(rig.state) : rig.state),
    useFrame: (callback: (state: unknown, delta: number) => void) =>
      useEffect(() => {
        rig.frames.add(callback);
        return () => void rig.frames.delete(callback);
      }),
    addAfterEffect: (callback: () => void) => {
      rig.after.add(callback);
      return () => rig.after.delete(callback);
    },
  };
});

afterEach(() => {
  cleanup();
  letGo();
  setVisualTerm('artH1', 0);
  setVisualTerm('artH3', 0);
  useCameraStore.getState().cancelAnimation();
});

/** Flies from dock to dock and calls `ask` before frame `at`; gives the frame of each change-over. */
function fly(at: number, ask: () => void): number[] {
  const kept: number[] = [];
  let frame = 0;
  const clock = { elapsedTime: 0 };
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(...CAMERA_PRESETS[6].position);
  const scene = new THREE.Scene();
  const truck = new THREE.Group();
  truck.name = 'shipping-truck';
  truck.add(new THREE.Object3D());
  truck.position.set(18, 0, 120);
  scene.add(truck);
  scene.updateMatrixWorld(true);
  rig.state = {
    camera,
    scene,
    clock,
    size: { width: 1280, height: 720 },
    gl: {
      domElement: document.createElement('canvas'),
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(8, 8),
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      copyFramebufferToTexture: () => kept.push(frame),
      render: () => {},
    },
  };
  const controls = { current: { target: new THREE.Vector3(...CAMERA_PRESETS[6].target) } };
  render(
    <>
      <CameraController orbitControlsRef={controls as never} />
      <Ride controls={controls} />
    </>
  );
  act(() => useCameraStore.getState().setPreset(5));
  for (; frame < 300; frame += 1) {
    if (frame === at) act(ask);
    act(() => {
      clock.elapsedTime += 1 / 60;
      for (const callback of [...rig.frames]) callback({}, 1 / 60);
      for (const callback of [...rig.after]) callback();
    });
  }
  return kept;
}

it('begins the ride, whichever frame it is asked for in', () => {
  setVisualTerm('artH1', 1);
  setVisualTerm('artH3', 1);
  const [cut] = fly(-1, () => {});
  expect(cut).toBeGreaterThan(0);
  expect(useCameraStore.getState().isAnimating).toBe(false);
  for (const at of [cut - 1, cut, cut + 1]) {
    cleanup();
    letGo();
    fly(at, () => rideAlong('shipping-truck'));
    expect(useRideStore.getState(), `frame ${at}`).toMatchObject({
      riding: 'shipping-truck',
      wanted: null,
    });
  }
});
