import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import {
  GALLERY_DECK_TOP as TOP,
  LIFT_X,
  clearGallery,
  walkGallery,
} from '../constants/galleryLayout';
import { STAIR } from '../constants/oldMillLayout';
import { galleryLift as lift, useLiftPrompt } from './galleryLift';
import { galleryStair as stair } from './galleryStair';

const EYE = 1.7;
const DT = 1 / 60;
let camera: PerspectiveCamera;
/** One drawn frame of a walk with a key held: the controller, then the stair. */
function frame(forward = 1, { chair = false, walking = true, strafe = 0, sprint = false } = {}) {
  if (walking) {
    lift.carry(camera, chair ? 1.22 : EYE, DT);
    if (lift.upstairs) lift.walk(camera, strafe, forward, sprint, DT);
    else if (forward) {
      // The hall floor, with nothing in the way.
      camera.position.x += -Math.sin(camera.rotation.y) * forward * 1.4 * DT;
      camera.position.z += -Math.cos(camera.rotation.y) * forward * 1.4 * DT;
    }
  }
  stair.update(camera, DT, walking, false, chair);
}
const east = -Math.PI / 2;
function atTheFoot(yaw = east) {
  camera.position.set(STAIR.x - 1.4, EYE, STAIR.z - 0.75);
  camera.rotation.set(0, yaw, 0, 'YXZ');
}

beforeEach(() => {
  camera = new PerspectiveCamera(75, 1.5, 0.5, 300);
  lift.installed = true;
  stair.install();
  stair.reduced = false;
});
afterEach(() => {
  stair.remove();
  lift.reset();
  lift.installed = false;
});

describe('climbing the stair', () => {
  it('carries a walker from the hall floor to the deck and back, with no key but forward', () => {
    atTheFoot();
    let last = camera.position.clone(),
      frames = 0;
    for (; frames < 4000 && !(lift.upstairs && !stair.climbing); frames++) {
      frame();
      const step = camera.position.distanceTo(last);
      // Never thrown, never dropped, never through the column or the rail.
      expect(step).toBeLessThan(0.05);
      if (stair.climbing && stair.tread > 0 && stair.tread < STAIR.treads) {
        const r = Math.hypot(camera.position.x - STAIR.x, camera.position.z - STAIR.z);
        expect(r).toBeGreaterThan(0.4);
        expect(r).toBeLessThan(0.98);
      }
      last = camera.position.clone();
    }
    expect(camera.position.y).toBeCloseTo(EYE + TOP);
    expect(camera.position.x).toBeGreaterThan(-20.9);
    expect(clearGallery(camera.position.x, camera.position.z)).toBe(true);
    // Between ten and twenty-five seconds: a climb, not a chore.
    expect(frames * DT).toBeGreaterThan(10);
    expect(frames * DT).toBeLessThan(25);

    // They set off facing east and come out facing east, straight through the gate.
    expect(Math.sin(camera.rotation.y - east)).toBeCloseTo(0);
    for (let i = 0; i < 40; i++) frame();
    // Turn round and go down again.
    camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
    for (frames = 0; frames < 4000 && lift.upstairs; frames++) frame();
    expect(camera.position.y).toBeCloseTo(EYE);
    expect(camera.position.x).toBeLessThan(STAIR.x - 0.3);
    expect(camera.position.z).toBeLessThan(STAIR.z - 0.36);
  });

  it('sends the empty lift after them, and its prompt is there on both floors', () => {
    atTheFoot();
    for (let i = 0; i < 4000 && !(lift.upstairs && !stair.climbing); i++) frame();
    let before = lift.height;
    for (let i = 0; i < 600; i++) {
      frame(0);
      expect(Math.abs(lift.height - before)).toBeLessThan(0.05);
      expect(lift.lower + lift.upper).toBe(0);
      before = lift.height;
    }
    expect(lift.height).toBe(TOP);
    camera.position.set(LIFT_X, EYE + TOP, 15.6);
    lift.carry(camera, EYE, 0);
    expect(useLiftPrompt.getState().label).toBe('liftDown');

    camera.position.set(-20.6, EYE + TOP, 20.05);
    camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
    for (let i = 0; i < 4000 && lift.upstairs; i++) frame();
    for (let i = 0; i < 600; i++) frame(0);
    expect(lift.height).toBe(0);
  });

  it('lets a walker change their mind half way, and turns the view with the stair', () => {
    atTheFoot();
    for (let i = 0; i < 300; i++) frame();
    expect(stair.climbing).toBe(true);
    const height = camera.position.y,
      yaw = camera.rotation.y;
    expect(height).toBeGreaterThan(EYE + 0.8);
    for (let i = 0; i < 60; i++) frame(-1);
    expect(camera.position.y).toBeLessThan(height - 0.3);
    expect(Math.abs(camera.rotation.y - yaw)).toBeGreaterThan(0.2);
  });

  it('leaves the view alone for anyone who has asked for less movement', () => {
    stair.reduced = true;
    atTheFoot();
    for (let i = 0; i < 200; i++) frame();
    expect(stair.climbing).toBe(true);
    expect(camera.rotation.y).toBeCloseTo(east);
  });
});

describe('who the stair refuses, and where it leaves people', () => {
  it('does not take a wheelchair, from either floor', () => {
    atTheFoot();
    camera.position.y = 1.22;
    for (let i = 0; i < 90; i++) frame(1, { chair: true });
    expect(lift.upstairs).toBe(false);
    lift.upstairs = true;
    lift.height = TOP;
    camera.position.set(-20.6, 1.22 + TOP, 20.05);
    camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
    for (let i = 0; i < 200; i++) frame(1, { chair: true });
    expect(camera.position.x).toBeGreaterThanOrEqual(-20.84);
    expect(camera.position.y).toBeCloseTo(1.22 + TOP);
  });

  it('puts someone who sits down on the stair on the nearest floor', () => {
    for (const [frames, up] of [
      [250, false],
      [650, true],
    ] as const) {
      lift.reset();
      atTheFoot();
      for (let i = 0; i < frames; i++) frame();
      expect(stair.climbing).toBe(true);
      frame(0, { chair: true });
      expect(stair.climbing).toBe(false);
      expect(lift.upstairs).toBe(up);
      expect(camera.position.y).toBeCloseTo(1.22 + (up ? TOP : 0));
      if (up) expect(clearGallery(camera.position.x, camera.position.z)).toBe(true);
    }
  });

  it('puts them back on the same tread after a look at the overview', () => {
    atTheFoot();
    for (let i = 0; i < 500; i++) frame();
    const stood = camera.position.clone();
    const tread = stair.tread;
    // V: the controller lets go, the camera flies off, frames go by.
    lift.reset();
    camera.position.set(-36, 14, 48);
    for (let i = 0; i < 30; i++) frame(0, { walking: false });
    // V again: `returnToWalkPlace` asks whether that spot can be stood on upstairs.
    expect(clearGallery(stood.x, stood.z)).toBe(true);
    lift.upstairs = true;
    lift.height = TOP;
    camera.position.set(stood.x, EYE + TOP, stood.z);
    frame(0);
    expect(stair.climbing).toBe(true);
    expect(stair.tread).toBeCloseTo(tread);
    expect(camera.position.y).toBeCloseTo(stood.y);
    // Once they have walked on, that spot is only air again.
    for (let i = 0; i < 90; i++) frame();
    expect(clearGallery(stood.x, stood.z)).toBe(false);
  });

  it('keeps out of route-finding, and of people who only walk past the foot', () => {
    lift.upstairs = true;
    frame(0);
    const thought = { x: -20.6, z: 20.05 };
    walkGallery(thought, -2, 0);
    expect(thought.x).toBeGreaterThanOrEqual(-20.84);
    expect(stair.climbing).toBe(false);
    lift.reset();
    camera.position.set(STAIR.x - 0.36, EYE, STAIR.z - 2.4);
    camera.rotation.set(0, Math.PI, 0, 'YXZ');
    for (let i = 0; i < 80; i++) frame();
    expect(lift.upstairs).toBe(false);
  });

  it('leaves the deck railed when the stair is not there', () => {
    stair.remove();
    lift.upstairs = true;
    camera.position.set(-20.6, EYE + TOP, 20.05);
    camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
    for (let i = 0; i < 200; i++) lift.walk(camera, 0, 1, false, DT);
    expect(camera.position.x).toBeGreaterThanOrEqual(-20.84);
  });
});
