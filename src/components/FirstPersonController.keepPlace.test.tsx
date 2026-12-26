import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three-stdlib';
import { GALLERY_DECK_TOP } from '../constants/galleryLayout';
import { shiftGate, useWalkShift } from '../stores/walkShift';
import { useUIStore } from '../stores/uiStore';
import { forgetWalkPlace } from '../stores/walkPlace';
import { galleryLift } from '../stores/galleryLift';
import { route42 } from '../stores/route42Ride';
import { useRoomConsole } from '../hooks/useWalkLesson';
import { useWheelchairMode } from '../stores/wheelchairMode';
import { positionRegistry } from '../utils/positionRegistry';
import { walkingCollides } from '../utils/firstPersonSpawn';
import { sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import {
  forkliftBoardable,
  manualForkliftInput,
  useForkliftDriveStore,
} from '../stores/forkliftDriveStore';
import { FirstPersonController, FPSInstructions } from './FirstPersonController';
import { MobileFirstPersonController } from './mobile/MobileFirstPersonController';

const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_: unknown, _dt: number) => {},
  lock: () => {},
  unlock: () => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (cb: typeof rig.frame) => {
    rig.frame = cb;
  },
}));
vi.mock('@react-three/drei', () => ({
  PointerLockControls: ({ onLock, onUnlock }: { onLock: () => void; onUnlock: () => void }) => {
    rig.lock = onLock;
    rig.unlock = onUnlock;
    return null;
  },
}));

let owner: Element | null = null;
const request = vi.fn<() => Promise<void>>();
/** The browser grants the capture, and tells the page. */
const grant = () => {
  owner = rig.canvas;
  fireEvent(document, new Event('pointerlockchange'));
};
/** Escape, or the window losing focus: the browser takes the capture away. */
const free = () =>
  act(() => {
    owner = null;
    rig.unlock();
    fireEvent(document, new Event('pointerlockchange'));
  });
const step = (seconds = 1 / 60) => act(() => rig.frame({}, seconds));
const ui = () => useUIStore.getState();
const key = (code: string, type = 'keydown') =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  });
const click = () => {
  for (const type of ['pointerdown', 'pointerup'])
    fireEvent(
      rig.canvas,
      new PointerEvent(type, { pointerId: 1, button: 0, clientX: 80, clientY: 80, bubbles: true })
    );
};
const place = () => rig.camera.position.clone();

/** Built as drei builds them, while React renders. Building them looks at the origin. */
const Orbit = () => {
  useMemo(() => new OrbitControls(rig.camera), []);
  return null;
};
/** App's own rule: the controller is mounted for the length of the walk, then the orbit controls. */
const Walk = ({ phone = false }: { phone?: boolean }) => {
  const walking = useUIStore((s) => s.fpsMode);
  if (!walking) return <Orbit />;
  return phone ? <MobileFirstPersonController /> : <FirstPersonController />;
};
const leave = () => act(() => ui().setFpsMode(false));
const enter = () => act(() => ui().setFpsMode(true));

/** Open floor beside the packers. */
const PACKERS = { x: -14, z: -4 };
/** Open floor in the west of the hall, for the forklift. */
const FORKLIFT = { x: -30, z: 10 };

beforeEach(() => {
  forgetWalkPlace();
  owner = null;
  rig.camera = new THREE.PerspectiveCamera();
  rig.camera.position.set(PACKERS.x, 12, PACKERS.z);
  rig.canvas = document.createElement('canvas');
  rig.canvas.dataset.millosFpsEntry = 'true';
  document.body.append(rig.canvas);
  request.mockReset().mockResolvedValue();
  rig.canvas.requestPointerLock = request;
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => owner });
  Object.defineProperty(document, 'exitPointerLock', {
    configurable: true,
    value: vi.fn(() => {
      owner = null;
    }),
  });
  ui().setFpsMode(true);
});
afterEach(() => {
  cleanup();
  rig.canvas.remove();
  forgetWalkPlace();
  galleryLift.reset();
  galleryLift.installed = false;
  route42.riding = false;
  positionRegistry.unregister('forklift-1');
  forkliftBoardable.clear();
  useForkliftDriveStore.setState({ drivenId: null, inReachId: null });
  useWalkShift.setState({ stage: null, parked: undefined, spawn: false, brief: undefined });
  useRoomConsole.setState({ open: false });
  useWheelchairMode.getState().setEnabled(false);
  ui().setFpsMode(false);
  for (const name of ['pointerLockElement', 'exitPointerLock'])
    Reflect.deleteProperty(document, name);
});

function boardForklift() {
  positionRegistry.register('forklift-1', FORKLIFT.x, FORKLIFT.z, 0, 1, true, 0);
  forkliftBoardable.set('forklift-1', true);
  rig.camera.position.set(FORKLIFT.x - 1.5, rig.camera.position.y, FORKLIFT.z);
  step();
  key('KeyE');
  step();
  expect(useForkliftDriveStore.getState().drivenId).toBe('forklift-1');
}

describe('Escape on a walk', () => {
  it('frees the mouse and leaves the player standing at the packers, able to walk and look', () => {
    const locked = vi.fn();
    render(
      <>
        <FirstPersonController onLockChange={locked} />
        <FPSInstructions visible={false} />
      </>
    );
    act(() => {
      owner = rig.canvas;
      rig.lock();
    });
    step();
    const stood = place();
    free();
    step();
    expect(ui()).toMatchObject({ fpsMode: true, fpsDragLook: true });
    expect(locked.mock.calls).toEqual([[true], [false]]);
    expect(place()).toEqual(stood);
    key('KeyW');
    step(0.1);
    key('KeyW', 'keyup');
    // The first tenth of a second, while the walk gets going (H2).
    expect(place().distanceTo(stood)).toBeGreaterThan(0.03);
  });

  it('lets go of the keys that were held, so nobody walks on alone', () => {
    render(<FirstPersonController />);
    act(() => {
      owner = rig.canvas;
      rig.lock();
    });
    key('KeyW');
    free();
    const stood = place();
    step(0.1);
    expect(place()).toEqual(stood);
  });

  it('keeps the driver in the seat, and the next click takes the mouse back without stepping down', () => {
    render(<FirstPersonController />);
    act(() => {
      owner = rig.canvas;
      rig.lock();
    });
    boardForklift();
    free();
    expect(useForkliftDriveStore.getState().drivenId).toBe('forklift-1');
    key('KeyW');
    step();
    expect(manualForkliftInput.throttle).toBe(1);
    key('KeyW', 'keyup');

    click();
    expect(request).toHaveBeenCalledTimes(1);
    act(grant);
    expect(useForkliftDriveStore.getState().drivenId).toBe('forklift-1');
    expect(ui()).toMatchObject({ fpsMode: true, fpsDragLook: false });
  });

  it('a lesson still borrows the mouse and never turns the walk into a drag', () => {
    render(<FirstPersonController />);
    act(() => {
      owner = rig.canvas;
      rig.lock();
    });
    act(() => useRoomConsole.setState({ open: true }));
    act(() => rig.unlock());
    expect(ui()).toMatchObject({ fpsMode: true, fpsDragLook: false });
  });
});

describe('a click on the floor', () => {
  const freed = () => {
    render(<FirstPersonController />);
    act(() => {
      owner = rig.canvas;
      rig.lock();
    });
    step();
    free();
    step();
  };

  it('captures the mouse again, and the drag controls go only once it is granted', () => {
    freed();
    click();
    expect(request).toHaveBeenCalledTimes(1);
    expect(ui().fpsDragLook).toBe(true);
    act(grant);
    expect(ui().fpsDragLook).toBe(false);
    const before = rig.camera.quaternion.clone();
    const moved = new MouseEvent('mousemove');
    Object.defineProperties(moved, { movementX: { value: 40 }, movementY: { value: 0 } });
    act(() => void document.dispatchEvent(moved));
    expect(rig.camera.quaternion.angleTo(before)).toBeGreaterThan(0.05);
    // And Escape frees it again from there.
    free();
    expect(ui()).toMatchObject({ fpsMode: true, fpsDragLook: true });
  });

  it('refused, changes nothing, and can be asked again', async () => {
    freed();
    request.mockRejectedValueOnce(new DOMException('Too soon', 'NotAllowedError'));
    await act(async () => click());
    expect(ui()).toMatchObject({ fpsMode: true, fpsDragLook: true });
    click();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('granted after the player has left, gives the mouse straight back', () => {
    freed();
    click();
    leave();
    act(grant);
    expect(document.exitPointerLock).toHaveBeenCalled();
    expect(ui().fpsMode).toBe(false);
  });

  it('never captures the mouse of a player who chose drag controls', () => {
    act(() => useUIStore.setState({ fpsDragLook: true }));
    render(<FirstPersonController />);
    step();
    click();
    expect(request).not.toHaveBeenCalled();
  });

  it('clocks in at the gate, as E does there', () => {
    useUIStore.setState({ fpsDragLook: true });
    rig.camera.position.set(shiftGate[0], 12, shiftGate[1]);
    render(<FirstPersonController />);
    rig.camera.position.x = shiftGate[0];
    rig.camera.position.z = shiftGate[1];
    step();
    act(() => useWalkShift.setState({ stage: 'clockIn' }));
    key('KeyE');
    expect(useWalkShift.getState().stage).toBe('sampleMill');
  });
});

describe.each([
  ['desktop', false],
  ['phone', true],
])('V twice (%s)', (_, phone) => {
  const orbit = () => rig.camera.position.set(60, 40, 60);

  it('puts the player back where they stood, the same way round', () => {
    render(<Walk phone={phone} />);
    step();
    rig.camera.position.x += 3;
    step();
    const stood = place();
    leave();
    orbit();
    enter();
    expect(place().distanceTo(stood)).toBeLessThan(1);
    expect(walkingCollides(rig.camera.position.x, rig.camera.position.z)).toBe(false);
    // Any way but to the origin, where the orbit controls turn the camera as they are built.
    rig.camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), 1.2);
    step();
    const heading = new THREE.Euler().setFromQuaternion(rig.camera.quaternion, 'YXZ').y;
    leave();
    rig.camera.lookAt(500, 0, -200);
    enter();
    const back = new THREE.Euler().setFromQuaternion(rig.camera.quaternion, 'YXZ').y;
    expect(back).toBeCloseTo(heading, 5);
  });

  it('returns to the sifting gallery, not to the hall under it', () => {
    galleryLift.installed = true;
    render(<Walk phone={phone} />);
    galleryLift.upstairs = true;
    galleryLift.height = GALLERY_DECK_TOP;
    rig.camera.position.set(0, GALLERY_DECK_TOP + 1.7, 23.8);
    step();
    leave();
    expect(galleryLift.upstairs).toBe(false);
    orbit();
    enter();
    step();
    expect(galleryLift.upstairs).toBe(true);
    expect(place().distanceTo(new THREE.Vector3(0, GALLERY_DECK_TOP + 1.7, 23.8))).toBeLessThan(
      0.01
    );
  });

  it('returns beside the forklift, on the floor and never in its cab', () => {
    render(<Walk phone={phone} />);
    positionRegistry.register('forklift-1', FORKLIFT.x, FORKLIFT.z, 0, 1, true, 0);
    useForkliftDriveStore.setState({ drivenId: 'forklift-1' });
    rig.camera.position.set(FORKLIFT.x, 2.4, FORKLIFT.z);
    step();
    leave();
    expect(useForkliftDriveStore.getState().drivenId).toBeNull();
    orbit();
    enter();
    const { x, y, z } = place();
    const away = Math.hypot(x - FORKLIFT.x, z - FORKLIFT.z);
    expect(away).toBeGreaterThan(1.2);
    expect(away).toBeLessThan(3);
    expect(y).toBeCloseTo(sampleWalkingGroundHeight(x, z, 64) + 1.7, 5);
  });

  it('changes to the wheelchair and back on the spot, not at an older place', () => {
    render(<Walk phone={phone} />);
    step();
    leave();
    enter();
    rig.camera.position.x += 3;
    step();
    const stood = place();
    for (const chair of [true, false]) {
      act(() => useWheelchairMode.getState().setEnabled(chair));
      step();
      expect(Math.hypot(place().x - stood.x, place().z - stood.z)).toBeLessThan(1);
    }
  });

  it('returns from a moving ride to where it was boarded', () => {
    render(<Walk phone={phone} />);
    step();
    const boarded = place();
    galleryLift.moving = true;
    rig.camera.position.y += 5;
    leave();
    orbit();
    enter();
    expect(place().distanceTo(boarded)).toBeLessThan(1);
  });
});

it('a first walk still starts under the camera, and so does one after a mount with no walk', () => {
  ui().setFpsMode(false);
  const view = render(<MobileFirstPersonController />);
  view.unmount();
  rig.camera.position.set(PACKERS.x, 12, PACKERS.z);
  ui().setFpsMode(true);
  render(<Walk />);
  expect(Math.hypot(place().x - PACKERS.x, place().z - PACKERS.z)).toBeLessThan(2);
});

it('says in the key list that Escape frees the mouse first and V leaves', () => {
  render(<FPSInstructions visible />);
  expect(screen.getByText('Esc').closest('div')).toHaveTextContent(
    'Free the mouse, then leave the walk'
  );
  expect(screen.getByText('V').closest('div')).toHaveTextContent('Exit first-person');
});
