import { act, cleanup, render, renderHook } from '@testing-library/react';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CAMERA_DEPTH,
  EXTERIOR_LAYERS,
  FLOOR_LAYERS,
  FOOT_SIGHT_NEAR,
} from '../constants/renderLayers';
import { LIFT_X, LIFT_Z } from '../constants/galleryLayout';
import { setVisualTerm } from '../runtime/visualTerms';
import { SEAT_SIGHT_NEAR } from '../constants/forkliftSeatView';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';
import { galleryLift } from '../stores/galleryLift';
import { useUIStore } from '../stores/uiStore';
import { SEATED_EYE } from '../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../utils/cameraNavigation';
import { useFootSight } from './useFootSight';

const rig = vi.hoisted(() => ({
  camera: null as unknown as PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_: unknown, _dt: number) => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (step: typeof rig.frame) => {
    rig.frame = step;
  },
}));
vi.mock('@react-three/drei', () => ({ PointerLockControls: () => null }));
import { FirstPersonController } from '../components/FirstPersonController';
import { MobileFirstPersonController } from '../components/mobile/MobileFirstPersonController';

beforeEach(() => {
  rig.camera = new PerspectiveCamera(65, 16 / 9, CAMERA_DEPTH.near, CAMERA_DEPTH.far);
  rig.canvas = document.createElement('canvas');
});
afterEach(() => {
  cleanup();
  galleryLift.reset();
  useUIStore.getState().setFpsMode(false);
  setVisualTerm('artA20', 0);
});

/** Whether a point this far down the view, at the picture's corner, is drawn. */
const inView = (camera: PerspectiveCamera, metres: number) => {
  const corner = new Vector3(0.999, 0.999, 0.5).unproject(camera).normalize();
  return corner.multiplyScalar(metres).project(camera).z > -1;
};

describe('how near the view begins', () => {
  it('keeps a face, a hen and a frog at 40 cm whole, corner to corner', () => {
    const camera = new PerspectiveCamera(75, 16 / 9, FOOT_SIGHT_NEAR, CAMERA_DEPTH.far);
    expect(inView(camera, 0.4)).toBe(true);
    camera.near = 0.25;
    camera.updateProjectionMatrix();
    expect(inView(camera, 0.4)).toBe(false);
    camera.near = CAMERA_DEPTH.near;
    camera.updateProjectionMatrix();
    expect(inView(camera, 1.2)).toBe(false);
  });

  it('still tells the ground’s layers apart, near and far', () => {
    const { far } = CAMERA_DEPTH;
    /** Stored depth of something `d` metres in front, and one step of 24 bits. */
    const depth = (d: number) => (far * (d - FOOT_SIGHT_NEAR)) / (d * (far - FOOT_SIGHT_NEAR));
    const STEP = 2 ** -24;
    const gap = Math.min(
      EXTERIOR_LAYERS.groundOverlay - EXTERIOR_LAYERS.ground,
      FLOOR_LAYERS.wornPrimary - FLOOR_LAYERS.puddle
    );
    expect(gap).toBeGreaterThan(0);
    for (const eye of [SEATED_EYE, FIRST_PERSON_EYE_HEIGHT, 13])
      for (let along = 0.5; along < 900; along *= 1.2) {
        // One view ray meets the upper layer here and the lower one further on.
        const [upper, lower] = [along, (along * eye) / (eye - gap)];
        expect((depth(lower) - depth(upper)) / STEP, `${eye} m up, ${along} m off`).toBeGreaterThan(
          eye > 10 ? 2 : 20
        );
      }
  });
});

describe('whose near plane it is', () => {
  it('follows the switch and hands the orbit its own back', () => {
    const { unmount } = renderHook(() => useFootSight(rig.camera));
    expect(rig.camera.near).toBe(CAMERA_DEPTH.near);
    act(() => setVisualTerm('artA20', 1));
    expect(rig.camera.near).toBe(FOOT_SIGHT_NEAR);
    act(() => setVisualTerm('artA20', 0));
    expect(rig.camera.near).toBe(CAMERA_DEPTH.near);
    act(() => setVisualTerm('artA20', 1));
    unmount();
    expect(rig.camera.near).toBe(CAMERA_DEPTH.near);
  });

  it('comes closer in a forklift’s seat, and goes back when the player steps down', () => {
    setVisualTerm('artA20', 1);
    setVisualTerm('artD2', 1);
    try {
      const { unmount } = renderHook(() => useFootSight(rig.camera));
      act(() => useForkliftDriveStore.setState({ drivenId: 'forklift-1' }));
      expect(rig.camera.near).toBe(SEAT_SIGHT_NEAR);
      act(() => useForkliftDriveStore.getState().exit());
      expect(rig.camera.near).toBe(FOOT_SIGHT_NEAR);
      act(() => useForkliftDriveStore.setState({ drivenId: 'forklift-1' }));
      unmount();
      expect(rig.camera.near).toBe(CAMERA_DEPTH.near);
    } finally {
      useForkliftDriveStore.setState({ drivenId: null });
      setVisualTerm('artD2', 0);
    }
  });

  it.each([
    ['desktop', FirstPersonController],
    ['touch', MobileFirstPersonController],
  ] as const)('is the orbit’s again after a walk that ends in the lift: %s', (_, Controller) => {
    setVisualTerm('artA20', 1);
    useUIStore.getState().setFpsMode(true);
    const { installed } = galleryLift;
    galleryLift.installed = true;
    try {
      rig.camera.position.set(LIFT_X, 20, LIFT_Z);
      const view = render(<Controller />);
      expect(rig.camera.near).toBe(FOOT_SIGHT_NEAR);
      // On the landing, called, and away: the lift draws its own cage closer still.
      rig.camera.position.set(LIFT_X, FIRST_PERSON_EYE_HEIGHT, LIFT_Z - 2.94);
      act(() => {
        rig.frame({}, 1 / 30);
        rig.camera.position.set(LIFT_X, FIRST_PERSON_EYE_HEIGHT, LIFT_Z - 2.94);
        rig.frame({}, 1 / 30);
        expect(galleryLift.request()).toBe(true);
        for (let i = 0; i < 40; i += 1) rig.frame({}, 1 / 30);
      });
      expect(galleryLift.moving).toBe(true);
      expect(rig.camera.near).toBeLessThan(FOOT_SIGHT_NEAR);
      view.unmount();
      expect(rig.camera.near).toBe(CAMERA_DEPTH.near);
    } finally {
      galleryLift.installed = installed;
    }
  });
});

describe('the seat in a forklift', () => {
  it.each([
    ['none', 1.78],
    ['A20', 1.6],
  ])('has its eye under the roof bars only with A20 on: %s', async (terms, eye) => {
    // The guard's bars run from 1.73 to 1.79 m, inside what the shorter view now shows. With the
    // driver's hands and dash (D2, on for everybody) the eye sits at 1.6 m.
    vi.resetModules();
    window.history.replaceState({}, '', `/?terms=${terms}`);
    const { FORKLIFT_SEAT_EYE } = await import('../simulation/vehicles/forkliftManualDrive');
    window.history.replaceState({}, '', '/');
    expect(FORKLIFT_SEAT_EYE[1]).toBe(eye);
  });
});
