/**
 * Where the player last stood on a walk, so that V puts them back there: the
 * same spot, the same floor and the same way round. Kept for the page only.
 *
 * A seat is not a place to stand. Leaving from a forklift comes back beside
 * it; leaving from the 42 or the lift comes back to where it was boarded.
 * Working if V twice moves nobody by more than a metre or to another floor
 * (FirstPersonController.keepPlace.test.tsx).
 */
import { Euler, type Camera } from 'three';
import { GALLERY_DECK_TOP, clearGallery } from '../constants/galleryLayout';
import { clampWalkingSpawn } from '../utils/castleNavigation';
import { FIRST_PERSON_RADIUS, findFreeWalkingSpawn } from '../utils/firstPersonSpawn';
import { forkliftStepDownPoint } from '../utils/forkliftBoarding';
import { sampleWalkingGroundHeight } from '../utils/stepFreeNavigation';
import { useForkliftDriveStore } from './forkliftDriveStore';
import { galleryLift } from './galleryLift';
import { route42 } from './route42Ride';
import { useWalkShift } from './walkShift';
import { useWheelchairMode } from './wheelchairMode';

interface WalkPlace {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  upstairs: boolean;
}

const _look = new Euler(0, 0, 0, 'YXZ');
/** Where they last stood on their own feet or wheels, updated in place each frame. */
const standing: WalkPlace & { known: boolean } = {
  x: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  upstairs: false,
  known: false,
};
/**
 * The way they looked in the walk's last frame, in a seat too. The camera itself no longer says
 * so when the walk is taken down: the orbit controls that follow it are built first, and three's
 * turn the camera to the origin as they are built.
 */
const facing = { yaw: 0, pitch: 0, known: false };
let left: WalkPlace | null = null;

const onRide = (): boolean => route42.riding || !!route42.released || galleryLift.moving;
/** True while a forklift, the 42 or the lift has the player: Escape must not throw them out. */
export const carriedOnWalk = (): boolean => onRide() || !!useForkliftDriveStore.getState().drivenId;

/** Call each frame of a walk. While something carries the player it notes only where they look. */
export function noteStanding(camera: Camera): void {
  _look.setFromQuaternion(camera.quaternion);
  facing.yaw = _look.y;
  facing.pitch = _look.x;
  facing.known = true;
  if (carriedOnWalk()) return;
  standing.x = camera.position.x;
  standing.z = camera.position.z;
  standing.yaw = _look.y;
  standing.pitch = _look.x;
  standing.upstairs = galleryLift.upstairs;
  standing.known = true;
}

/** Call as the player leaves the walk, before anything resets the cab or the rides. */
export function rememberWalkPlace(camera: Camera): void {
  const { drivenId } = useForkliftDriveStore.getState();
  if (!drivenId && onRide() && standing.known) {
    const { x, z, yaw, pitch, upstairs } = standing;
    left = { x, z, yaw, pitch, upstairs };
    return;
  }
  const beside = drivenId ? forkliftStepDownPoint(drivenId) : null;
  _look.setFromQuaternion(camera.quaternion);
  left = {
    x: beside?.[0] ?? camera.position.x,
    z: beside?.[1] ?? camera.position.z,
    yaw: facing.known ? facing.yaw : _look.y,
    pitch: facing.known ? facing.pitch : _look.x,
    upstairs: !drivenId && galleryLift.upstairs,
  };
}

export const forgetWalkPlace = (): void => {
  left = null;
  standing.known = false;
  facing.known = false;
};

/**
 * Put the player back where they left off. False when there is nowhere to go
 * back to, or a shift is about to start them at home: the caller then spawns
 * them as a first visit.
 */
export function returnToWalkPlace(camera: Camera, eye: number, segments: number): boolean {
  const place = left;
  if (!place || useWalkShift.getState().spawn) return false;
  if (![place.x, place.z, place.yaw, place.pitch].every(Number.isFinite)) return false;
  if (place.upstairs) {
    // The gallery has its own floor. Never drop someone from it into the hall.
    if (!galleryLift.installed || !clearGallery(place.x, place.z)) return false;
    galleryLift.upstairs = true;
    galleryLift.height = GALLERY_DECK_TOP;
    camera.position.set(place.x, eye + GALLERY_DECK_TOP, place.z);
  } else {
    const [nearX, nearZ] = clampWalkingSpawn(place.x, place.z, FIRST_PERSON_RADIUS);
    const [x, z] = findFreeWalkingSpawn(
      nearX,
      nearZ,
      segments,
      useWheelchairMode.getState().enabled
    );
    camera.position.set(x, eye + sampleWalkingGroundHeight(x, z, segments), z);
  }
  camera.quaternion.setFromEuler(_look.set(place.pitch, place.yaw, 0, 'YXZ'));
  return true;
}
