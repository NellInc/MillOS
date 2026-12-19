import { create } from 'zustand';
import { Euler, type Camera, type PerspectiveCamera } from 'three';
import { BUS_PORTAL } from '../constants/publicRealmLayout';
import {
  legSeconds,
  millPad,
  meadowPad,
  nearbyStop,
  Route42,
  type Stop,
} from '../simulation/route42';
import { selectInAppReducedMotion, useMotionPreferenceStore } from './motionPreferenceStore';
import { useForkliftDriveStore } from './forkliftDriveStore';
import { writeFirstPersonPose } from '../utils/firstPersonPose';

export const route42 = new Route42();
type Prompt =
  | 'callMill'
  | 'callMeadow'
  | 'waiting'
  | 'board'
  | 'exitMill'
  | 'exitMeadow'
  | 'traffic'
  | 'mill'
  | 'meadow'
  | null;
export const useRoutePrompt = create<{ label: Prompt; arrival: Stop | null }>(() => ({
  label: null,
  arrival: null,
}));
let near: Stop | null = null;
let available = false;
let previousHeading: number | null = null;
let nearX = 0,
  nearZ = 0;
let framing = false;
let motionQuery: MediaQueryList | undefined;
let gaze = 0;
let suspension = 0;
let aimYaw = 0,
  aimPitch = 0,
  aligned = 0;
const look = new Euler(0, 0, 0, 'YXZ');
// The world camera's 80 cm clip plane slices through the hand rims and
// window reveals. Keep the closer projection scoped to the passenger.
let cabinCamera: PerspectiveCamera | null = null;
let savedNear = 0;
function restoreProjection() {
  if (!cabinCamera) return;
  cabinCamera.near = savedNear;
  cabinCamera.updateProjectionMatrix();
  cabinCamera = null;
}

function prompt(label: Prompt, arrival: Stop | null = null) {
  const state = useRoutePrompt.getState();
  if (state.label !== label || state.arrival !== arrival)
    useRoutePrompt.setState({ label, arrival });
}
export function routeAvailable(value: boolean) {
  available = value;
  if (!value) {
    restoreProjection();
    route42.reset();
    near = null;
    previousHeading = null;
    prompt(null);
  }
}
export function leaveRoute() {
  restoreProjection();
  route42.leave();
  near = null;
  previousHeading = null;
  prompt(null);
}
export function requestRoute() {
  if (route42.riding) return true;
  if (!available || !near || useForkliftDriveStore.getState().drivenId) return false;
  route42.call(near, nearX, nearZ);
  return true;
}

// Run before the lock check. Unlocking the mouse must never detach the
// passenger in traffic. Add only the coach's turn so free look survives it.
export function carryPassenger(camera: Camera, eye: number) {
  const p = camera.position,
    r = route42;
  if (camera !== cabinCamera || !r.riding) {
    restoreProjection();
    const perspective = camera as PerspectiveCamera;
    if (r.riding && perspective.isPerspectiveCamera && perspective.near > 0.24) {
      cabinCamera = perspective;
      savedNear = perspective.near;
      perspective.near = 0.24;
      perspective.updateProjectionMatrix();
    }
  }
  if (r.released) {
    const pad = r.released === 'mill' ? millPad : meadowPad;
    p.set(pad.x, eye - 0.02, pad.z);
    // A reset can also release the passenger. Only the completed lift
    // crossing hands the next leg to walking directions.
    const arrival = r.phase === 'dwell' ? r.released : null;
    r.released = null;
    previousHeading = null;
    // Arrival subscribers can read the walking pose before the next frame.
    writeFirstPersonPose(p.x, p.z, camera.rotation.y);
    prompt(null, arrival);
    return true;
  }
  if (!r.riding) {
    near =
      available && !useForkliftDriveStore.getState().drivenId && Math.abs(p.y - eye + 0.02) < 0.045
        ? nearbyStop(p.x, p.z)
        : null;
    nearX = p.x;
    nearZ = p.z;
    if (r.request) r.waitAt(near ? p.x : NaN, near ? p.z : NaN);
    prompt(!near ? null : r.request ? 'waiting' : near === 'mill' ? 'callMeadow' : 'callMill');
    return false;
  }
  look.setFromQuaternion(camera.quaternion);
  const heading = r.viewHeading;
  if (previousHeading === null) {
    previousHeading = heading;
    const yaw = heading + Math.PI - look.y;
    aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    aimPitch = -0.14 - look.x;
    motionQuery =
      typeof window === 'undefined'
        ? undefined
        : window.matchMedia?.('(prefers-reduced-motion: reduce)');
    framing = true;
    gaze = 0;
    suspension = 0;
    aligned = 0;
    useForkliftDriveStore.getState().setInReach(null);
  }
  // Spread a half-turn over the approach instead of whipping through it
  // in the first 800 ms. Apply deltas only, so manual look remains additive.
  const t = r.phase === 'board' ? Math.min(1, r.elapsed / 1.8) : 1;
  const aim = t * t * (3 - 2 * t);
  look.y += heading - previousHeading;
  if (motionQuery?.matches || selectInAppReducedMotion(useMotionPreferenceStore.getState()))
    framing = false;
  if (framing) {
    look.y += aimYaw * (aim - aligned);
    // Raise the sightline from the hand rims to the path as the platform
    // settles. The actuator already eases to rest and holds on pause.
    const path =
      r.phase === 'opening' || r.phase === 'exit' ? 1 - r.bus.liftHeight / BUS_PORTAL.floor : 0;
    const pitch = aimPitch * aim + 0.08 * path;
    look.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, look.x + pitch - gaze));
    gaze = pitch;
  }
  aligned = aim;
  // A small fore/aft pitch as the springs take up drive, then settle
  // under braking. Never lift the chair, roll the horizon or steer yaw.
  const pitch = framing && r.phase === 'travel' ? ridePitch(r.stop, r.elapsed) : 0;
  look.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, look.x + pitch - suspension));
  suspension = pitch;
  previousHeading = heading;
  camera.quaternion.setFromEuler(look);
  r.rider(p, eye);
  prompt(
    r.phase === 'opening' || r.phase === 'exit'
      ? r.stop === 'mill'
        ? 'exitMill'
        : 'exitMeadow'
      : r.phase === 'board' || r.phase === 'close'
        ? 'board'
        : r.phase === 'clearance'
          ? 'traffic'
          : r.stop === 'mill'
            ? 'meadow'
            : 'mill'
  );
  return true;
}

export function ridePitch(from: Stop, elapsed: number) {
  const t = Math.max(0, Math.min(1, elapsed / legSeconds(from)));
  // Follow longitudinal load, returning to level on the cruising section.
  const end = Math.min(t, 1 - t);
  if (end >= 1 / 3) return 0;
  const load = Math.sin(3 * Math.PI * end);
  return (t < 0.5 ? 1 : -1) * 0.0054 * load * load;
}
