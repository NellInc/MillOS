import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createRailwayTrainPose,
  placeRailwayConsist,
  RAILWAY_CONSIST,
  RAILWAY_LEVELS,
  RAILWAY_STATION,
  sampleRailwayTrain,
} from '../../constants/railwayLayout';
import { interactPromptMessages } from '../FirstPersonController.messages';
import { createTranslator } from '../../i18n';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { activateAimedInteractable, findAimedInteractable } from '../../utils/worldInteractables';
import { offerCoachBoarding, placeCoachDoors } from './coachBoarding';
import { useBoarded } from './riverside/boarding';

const runtime = vi.hoisted(() => ({ benchmark: false }));
vi.mock('../../runtime/runtimeMode', async (original) => ({
  ...(await original<typeof import('../../runtime/runtimeMode')>()),
  isBenchmarkRuntime: () => runtime.benchmark,
}));

const pose = createRailwayTrainPose();
const vehicles = RAILWAY_CONSIST.map(() => ({ s: 0, x: 0, z: 0, yaw: 0 }));
/** The first hour, stepping the timetable, at which a train is in this phase on this track. */
function trainAt(phase: string, track: 1 | 2) {
  for (let hour = 0; hour < 96; hour += 0.002) {
    sampleRailwayTrain(hour, pose);
    if (pose.phase !== phase || pose.track !== track) continue;
    placeRailwayConsist(pose, vehicles);
    placeCoachDoors(pose, vehicles);
    return;
  }
  throw new Error(`no ${phase} train on track ${track}`);
}
const { platform1, platform2, centreZ } = RAILWAY_STATION;
const east = new THREE.Vector3(1, 0, 0);
const west = new THREE.Vector3(-1, 0, 0);
const eye = (x: number, height = FIRST_PERSON_EYE_HEIGHT) =>
  new THREE.Vector3(x, RAILWAY_LEVELS.platformTop + height, coachZ());
const coachZ = () => vehicles[2].z;

let withdraw = () => {};
beforeEach(() => {
  runtime.benchmark = false;
  useBoarded.setState(false);
  withdraw = offerCoachBoarding();
});
afterEach(() => {
  withdraw();
  useBoarded.setState(false);
});

it.each([
  ['on foot', FIRST_PERSON_EYE_HEIGHT],
  ['in the chair', SEATED_EYE],
])('offers the standing coach from its platform and boards on the activation, %s', (_, height) => {
  for (const [track, x, look] of [
    [1, platform1.maxX - 1, east],
    [2, platform2.minX + 1, west],
  ] as const) {
    trainAt('standing', track);
    expect(Math.abs(coachZ() - centreZ)).toBeLessThan(30);
    expect(findAimedInteractable(eye(x, height), look)?.prompt).toBe('boardTrain');
    expect(useBoarded.getState()).toBe(false);
    expect(activateAimedInteractable(eye(x, height), look)).toBe(true);
    expect(useBoarded.getState()).toBe(true);
    useBoarded.setState(false);
    // Looking away, or from the far platform, there is nothing to use.
    expect(findAimedInteractable(eye(x, height), look === east ? west : east)).toBeNull();
  }
  trainAt('standing', 2);
  expect(findAimedInteractable(eye(platform1.maxX - 0.2, height), east)).toBeNull();
});

it('offers nothing while the train moves, and nothing once it has gone', () => {
  for (const phase of ['arriving', 'departing'] as const) {
    trainAt(phase, 1);
    expect(findAimedInteractable(eye(platform1.maxX - 1), east), phase).toBeNull();
  }
  trainAt('standing', 1);
  const at = eye(platform1.maxX - 1);
  expect(findAimedInteractable(at, east)).not.toBeNull();
  pose.visible = false;
  placeCoachDoors(pose, vehicles);
  expect(findAimedInteractable(at, east)).toBeNull();
  // Nor from the ballast below the platform.
  trainAt('standing', 1);
  at.y = FIRST_PERSON_EYE_HEIGHT;
  expect(findAimedInteractable(at, east)).toBeNull();
});

it('adds nothing to a benchmark run', () => {
  withdraw();
  runtime.benchmark = true;
  withdraw = offerCoachBoarding();
  trainAt('standing', 1);
  expect(findAimedInteractable(eye(platform1.maxX - 1), east)).toBeNull();
});

it('is worded as the map’s own button is', async () => {
  const { riversideMessages } = await import('./riverside/Riverside.messages');
  for (const locale of ['en', 'pt-BR'] as const)
    expect(createTranslator(interactPromptMessages, locale)('boardTrain')).toBe(
      createTranslator(riversideMessages, locale)('board')
    );
});
