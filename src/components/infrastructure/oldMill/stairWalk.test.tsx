import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=B20'));

import { act, cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { GALLERY_DECK_TOP, clearGallery } from '../../../constants/galleryLayout';
import { STAIR } from '../../../constants/oldMillLayout';
import { galleryLift } from '../../../stores/galleryLift';
import { galleryStair } from '../../../stores/galleryStair';
import { useMobileControlStore } from '../../../stores/mobileControlStore';
import { useUIStore } from '../../../stores/uiStore';
import { forgetWalkPlace } from '../../../stores/walkPlace';
import { useWheelchairMode } from '../../../stores/wheelchairMode';
import { walkingCollides } from '../../../utils/firstPersonSpawn';
import { DEEPEST_DIP } from '../../../utils/walkRig';
import { FirstPersonController } from '../../FirstPersonController';
import { MobileFirstPersonController } from '../../mobile/MobileFirstPersonController';

// The real controllers and the hall's real walls, with the stair's own frame before theirs, as in the game.
const rig = vi.hoisted(() => ({
  camera: null as unknown as THREE.PerspectiveCamera,
  canvas: null as unknown as HTMLCanvasElement,
  frame: (_: unknown, _dt: number) => {},
  lock: () => {},
}));
vi.mock('@react-three/fiber', () => ({
  useThree: () => ({ camera: rig.camera, gl: { domElement: rig.canvas } }),
  useFrame: (callback: typeof rig.frame) => {
    rig.frame = callback;
  },
}));
vi.mock('@react-three/drei', () => ({
  PointerLockControls: ({ onLock }: { onLock: () => void }) => {
    rig.lock = onLock;
    return null;
  },
}));

const DT = 1 / 60;
const chair = () => useWheelchairMode.getState().enabled;
const step = (dt = DT) =>
  act(() => {
    const walking = useUIStore.getState().fpsMode;
    galleryStair.update(rig.camera, dt, walking, false, chair());
    if (walking) rig.frame({}, dt);
  });
const key = (code: string, type = 'keydown') =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  });
const Walk = ({ phone }: { phone: boolean }) =>
  useUIStore((s) => s.fpsMode) ? (
    phone ? (
      <MobileFirstPersonController />
    ) : (
      <FirstPersonController />
    )
  ) : null;

/** On the floor west of the stair, looking at it. */
function start(phone: boolean) {
  rig.camera.position.set(STAIR.x - 1.6, 12, STAIR.z - 0.75);
  render(<Walk phone={phone} />);
  if (!phone) act(() => rig.lock());
  step();
  rig.camera.position.set(STAIR.x - 1.6, rig.camera.position.y, STAIR.z - 0.75);
  if (!phone) rig.camera.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
}
/** On the deck, facing the stair's gate. */
function startOnDeck() {
  start(false);
  galleryLift.upstairs = true;
  galleryLift.height = GALLERY_DECK_TOP;
  rig.camera.position.set(-20.6, 1.7 + GALLERY_DECK_TOP, 20.05);
  rig.camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
}
/** V, whatever keys are held, and V again. The first frame back is not drawn yet. */
function leaveAndReturn(meanwhile = () => {}) {
  act(() => useUIStore.getState().setFpsMode(false));
  step();
  act(meanwhile);
  step();
  act(() => useUIStore.getState().setFpsMode(true));
  act(() => rig.lock());
}
const forward = (phone: boolean, on: boolean) =>
  phone
    ? act(() => useMobileControlStore.getState().setDpadDirection(on ? { x: 0, y: -1 } : null))
    : key('KeyW', on ? 'keydown' : 'keyup');

beforeEach(() => {
  forgetWalkPlace();
  rig.camera = new THREE.PerspectiveCamera();
  rig.canvas = document.createElement('canvas');
  document.body.append(rig.canvas);
  rig.canvas.requestPointerLock = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    get: () => rig.canvas,
  });
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: vi.fn() });
  galleryLift.installed = true;
  galleryStair.install();
  useUIStore.getState().setFpsMode(true);
});
afterEach(() => {
  cleanup();
  useMobileControlStore.getState().setDpadDirection(null);
  useWheelchairMode.getState().setEnabled(false);
  useUIStore.getState().setFpsMode(false);
  galleryStair.remove();
  galleryLift.reset();
  galleryLift.installed = false;
  forgetWalkPlace();
  rig.canvas.remove();
  for (const name of ['pointerLockElement', 'exitPointerLock'])
    Reflect.deleteProperty(document, name);
});

const yaw = () => new THREE.Euler().setFromQuaternion(rig.camera.quaternion, 'YXZ').y;
/** Puts the view where a thumb or a mouse would have turned it. */
const facing = (want: number) =>
  act(() => {
    // Both controllers fold in a turn that the stair makes, so make one.
    galleryStair.climbing = true;
    rig.camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), want - yaw());
    rig.frame({}, 0);
    galleryStair.climbing = false;
  });

for (const phone of [false, true])
  it(`${phone ? 'the phone' : 'the desktop'} walks up on to the deck by holding forward`, () => {
    start(phone);
    if (phone) facing(-Math.PI / 2);
    expect(yaw()).toBeCloseTo(-Math.PI / 2, 2);
    forward(phone, true);
    let climbed = false;
    for (let i = 0; i < 2400 && !(climbed && !galleryStair.climbing); i++) {
      step();
      climbed ||= galleryStair.climbing;
    }
    forward(phone, false);
    expect(climbed).toBe(true);
    expect(galleryLift.upstairs).toBe(true);
    // On the deck, less the dip of the step they are in (H2).
    const eye = 1.7 + GALLERY_DECK_TOP;
    expect(rig.camera.position.y).toBeLessThan(eye + 0.0005);
    expect(rig.camera.position.y).toBeGreaterThan(eye - DEEPEST_DIP - 0.0005);
    expect(rig.camera.position.x).toBeGreaterThan(-20.9);
    // Three whole turns: still facing the way they set off.
    expect(Math.sin(yaw() + Math.PI / 2)).toBeCloseTo(0, 1);
  }, 60_000);

it('comes back to the same tread when V is pressed twice', () => {
  start(false);
  forward(false, true);
  for (let i = 0; i < 480; i++) step();
  forward(false, false);
  step();
  expect(galleryStair.climbing).toBe(true);
  const stood = rig.camera.position.clone();
  expect(stood.y).toBeGreaterThan(3);
  leaveAndReturn();
  step();
  expect(rig.camera.position.distanceTo(stood)).toBeLessThan(0.02);
  expect(galleryStair.climbing).toBe(true);
}, 60_000);

// The slower the frames, the further the body has moved since the stair last looked.
for (const landing of [false, true])
  it(`comes back to the same place on the ${landing ? 'landing' : 'treads'} when V is pressed in a slow hurry`, () => {
    const dt = 1 / (landing ? 45 : 25);
    if (landing) startOnDeck();
    else start(false);
    key('ShiftLeft');
    forward(false, true);
    const there = () =>
      galleryStair.climbing &&
      (landing ? rig.camera.position.x < -21.4 : galleryStair.tread > STAIR.treads / 3);
    for (let i = 0; i < 400 && !there(); i++) step(dt);
    expect(there()).toBe(true);
    const stood = rig.camera.position.clone();
    leaveAndReturn();
    step(dt);
    expect(rig.camera.position.distanceTo(stood)).toBeLessThan(0.1);
    expect(galleryStair.climbing).toBe(true);
  }, 60_000);

for (const up of [false, true])
  it(`comes back in a chair on the ${up ? 'deck' : 'hall floor'} from the ${up ? 'upper' : 'lower'} half of the stair`, () => {
    start(false);
    forward(false, true);
    for (let i = 0; i < (up ? 800 : 480); i++) step();
    forward(false, false);
    step();
    expect(galleryStair.climbing).toBe(true);
    expect(galleryStair.tread > STAIR.treads / 2).toBe(up);
    leaveAndReturn(() => useWheelchairMode.getState().setEnabled(true));
    // From the first frame: nobody is thrown up to the deck's height to fall from it.
    for (let i = 0; i < 30; i++) {
      step();
      expect(rig.camera.position.y).toBeCloseTo(1.22 + (up ? GALLERY_DECK_TOP : 0), 2);
    }
    expect(galleryStair.climbing).toBe(false);
    expect(galleryLift.upstairs).toBe(up);
    const { x, z } = rig.camera.position;
    expect(up ? clearGallery(x, z) : !walkingCollides(x, z)).toBe(true);
  }, 60_000);

it('the way down lets go on the hall floor, clear of the iron', () => {
  startOnDeck();
  forward(false, true);
  for (let i = 0; i < 2400 && galleryLift.upstairs; i++) step();
  expect(galleryLift.upstairs).toBe(false);
  // And they can simply go on walking, back out to the aisle.
  const off = rig.camera.position.clone();
  for (let i = 0; i < 90; i++) step();
  forward(false, false);
  expect(rig.camera.position.y).toBeCloseTo(1.7, 2);
  expect(rig.camera.position.x).toBeLessThan(off.x - 1);
}, 60_000);
