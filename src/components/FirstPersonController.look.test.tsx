import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import * as THREE from 'three';
import { useUIStore } from '../stores/uiStore';
import { useLookSettings } from '../stores/lookSettings';
import { forgetWalkPlace } from '../stores/walkPlace';
import { useOperationsCampaignStore } from '../stores/operationsCampaignStore';
import { FirstPersonController } from './FirstPersonController';
import { openIncidentOnFoot } from './incidentOnFoot';
import { MobileFirstPersonController } from './mobile/MobileFirstPersonController';

const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_: unknown, _dt: number) => {},
  lock: () => {},
  props: {} as Record<string, unknown>,
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (cb: typeof rig.frame) => {
    rig.frame = cb;
  },
}));
vi.mock('@react-three/drei', () => ({
  PointerLockControls: (props: { onLock: () => void }) => {
    rig.lock = props.onLock;
    rig.props = props;
    return null;
  },
}));

const frames = (count: number) => {
  for (let i = 0; i < count; i++) act(() => rig.frame({}, 1 / 60));
};
const mouse = (movementX: number, movementY: number) =>
  act(() => {
    const event = new MouseEvent('mousemove');
    Object.defineProperties(event, {
      movementX: { value: movementX },
      movementY: { value: movementY },
    });
    document.dispatchEvent(event);
  });
const pointer = (type: string, clientX: number, clientY: number) =>
  fireEvent(
    rig.canvas,
    new PointerEvent(type, { pointerId: 1, button: 0, clientX, clientY, bubbles: true })
  );
const touch = (type: string, clientX: number, clientY: number) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { clientX, clientY };
  Object.assign(event, { targetTouches: [point], touches: [point] });
  fireEvent(rig.canvas, event);
};

/** Each way of looking, turning the view the same way: right and down. */
const routes = {
  'the captured mouse': {
    controller: <FirstPersonController />,
    enter: () => act(() => rig.lock()),
    turn: () => mouse(60, 40),
  },
  'a drag': {
    controller: <FirstPersonController />,
    enter: () => act(() => useUIStore.setState({ fpsDragLook: true })),
    turn: () => {
      pointer('pointerdown', 100, 100);
      pointer('pointermove', 160, 140);
      pointer('pointerup', 160, 140);
    },
  },
  'the arrow keys': {
    controller: <FirstPersonController />,
    enter: () => act(() => useUIStore.setState({ fpsDragLook: true })),
    turn: () => {
      for (const code of ['ArrowRight', 'ArrowDown']) fireEvent.keyDown(window, { code });
      frames(8);
      for (const code of ['ArrowRight', 'ArrowDown']) fireEvent.keyUp(window, { code });
    },
  },
  'a phone': {
    controller: <MobileFirstPersonController />,
    enter: () => {},
    turn: () => {
      touch('touchstart', 100, 100);
      touch('touchmove', 140, 130);
      touch('touchend', 140, 130);
      frames(240);
    },
  },
};
const euler = new THREE.Euler();
const facing = () => {
  euler.setFromQuaternion(rig.camera.quaternion, 'YXZ');
  return { yaw: euler.y, pitch: euler.x };
};

beforeEach(() => {
  forgetWalkPlace();
  useUIStore.getState().setFpsMode(true);
  rig.canvas = document.createElement('canvas');
  document.body.append(rig.canvas);
});
afterEach(() => {
  cleanup();
  rig.canvas.remove();
  useUIStore.getState().setFpsMode(false);
  useLookSettings.setState({ speed: 1, invertVertical: false });
});

it.each(Object.entries(routes))(
  'with %s, half the look speed turns half as far, and inverting turns up into down',
  (_, { controller, enter, turn }) => {
    const turned = (speed: number, invertVertical: boolean) => {
      useLookSettings.setState({ speed, invertVertical });
      rig.camera = new THREE.PerspectiveCamera();
      rig.camera.position.set(-30, 6, 10);
      const view = render(controller);
      enter();
      frames(1);
      const from = facing();
      turn();
      const to = facing();
      view.unmount();
      act(() => useUIStore.setState({ fpsMode: true, fpsDragLook: false }));
      const yaw = to.yaw - from.yaw;
      return { yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), pitch: to.pitch - from.pitch };
    };
    const usual = turned(1, false);
    expect(usual.yaw).toBeLessThan(-0.05);
    expect(usual.pitch).toBeLessThan(-0.05);
    const half = turned(0.5, false);
    expect(half.yaw / usual.yaw).toBeCloseTo(0.5, 3);
    expect(half.pitch / usual.pitch).toBeCloseTo(0.5, 3);
    const inverted = turned(1, true);
    expect(inverted.yaw).toBeCloseTo(usual.yaw, 5);
    expect(inverted.pitch).toBeCloseTo(-usual.pitch, 5);
  }
);

it('leaves the library no turning of its own, and keeps its limits up and down', () => {
  rig.camera = new THREE.PerspectiveCamera();
  render(<FirstPersonController />);
  expect(rig.props).toMatchObject({ pointerSpeed: 0 });
  // Uncaptured, moving the mouse is not looking.
  const before = facing();
  mouse(200, 0);
  expect(facing()).toEqual(before);
  act(() => rig.lock());
  mouse(0, 100_000);
  expect(facing().pitch).toBeCloseTo(-Math.PI / 2, 5);
  mouse(0, -200_000);
  expect(facing().pitch).toBeCloseTo(Math.PI / 2, 5);
});

// E at a beacon hands the captured mouse back so that its card can be pressed.
// The library, disabled in the same commit, never reports the unlock.
it('stops turning the view, and walking, once a beacon has handed the mouse back', () => {
  const held = ['pointerLockElement', 'exitPointerLock'].map(
    (key) => [key, Object.getOwnPropertyDescriptor(document, key)] as const
  );
  let owner: Element | null = rig.canvas;
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => owner });
  Object.defineProperty(document, 'exitPointerLock', {
    configurable: true,
    value: () => {
      owner = null;
    },
  });
  try {
    rig.camera = new THREE.PerspectiveCamera();
    rig.camera.position.set(-30, 6, 10);
    render(<FirstPersonController />);
    act(() => rig.lock());
    fireEvent.keyDown(window, { code: 'KeyW' });
    useOperationsCampaignStore.getState().resetCampaign();
    const incident = useOperationsCampaignStore.getState().triggerIncident('power_sag')!;
    act(() => void openIncidentOnFoot(incident.id));
    expect(document.pointerLockElement).toBeNull();
    frames(1);
    const [looked, stood] = [facing(), rig.camera.position.clone()];
    mouse(400, 0);
    frames(30);
    expect(facing()).toEqual(looked);
    expect(rig.camera.position.distanceTo(stood)).toBeLessThan(0.05);
  } finally {
    useOperationsCampaignStore.getState().resetCampaign();
    for (const [key, descriptor] of held)
      if (descriptor) Object.defineProperty(document, key, descriptor);
      else Reflect.deleteProperty(document, key);
  }
});
