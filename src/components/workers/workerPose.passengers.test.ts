import { expect, it } from 'vitest';
import { COACH_PHASE, createWorkerGesture, passengerFocus, passengerGesture } from './workerPose';

function sample(side: number, readerTime: number, door = 0, sails = 0) {
  const gesture = createWorkerGesture();
  const elapsed = readerTime - COACH_PHASE.reader;
  const seconds = elapsed + (side > 0 ? COACH_PHASE.post : COACH_PHASE.reader);
  const smile = passengerGesture(gesture, { side, bend: 0, brake: 0, door, sails }, seconds);
  return { ...gesture, smile, focus: passengerFocus(gesture) };
}

it('follows the facing page, then looks back up without releasing the post', () => {
  const page = sample(-1, 17.5);
  const watching = sample(1, 17.5);
  const answering = sample(1, 19.54);
  expect(page.holdY).toBe(1);
  expect(page.focus).toBe(1);
  expect(watching.focus).toBe(0);
  expect(watching.lookYaw).toBeLessThan(-0.9);
  expect(watching.lookPitch).toBeGreaterThan(0.25);
  expect(answering.lookPitch).toBeLessThan(0);
  expect(answering.smile).toBeGreaterThan(0.45);
  expect(answering.toolY).toBe(watching.toolY);
  expect(answering.holdY).toBe(0);
  expect(sample(1, 17.5 + 21.6).lookPitch).toBeCloseTo(watching.lookPitch, 8);
});

it('refocuses on the window or boarding passenger while the page stays in hand', () => {
  const door = sample(-1, 17.5, 1);
  expect(door.holdY).toBe(1);
  expect(door.focus).toBe(0);
  expect(sample(1, 17.5, 0, 0.8).lookPitch).toBeCloseTo(-0.245);
  expect(sample(1, 17.5, 1).lookPitch).toBeCloseTo(0.085);
});
