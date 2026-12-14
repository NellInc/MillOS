import { create } from 'zustand';
import { Euler, type Camera, type PerspectiveCamera } from 'three';
import { millPad, meadowPad, nearbyStop, Route42, type Stop } from '../simulation/route42';
import { useForkliftDriveStore } from './forkliftDriveStore';

export const route42 = new Route42();
type Prompt =
  | 'callMill'
  | 'callMeadow'
  | 'waiting'
  | 'board'
  | 'exit'
  | 'traffic'
  | 'mill'
  | 'meadow'
  | null;
export const useRoutePrompt = create<{ label: Prompt }>(() => ({ label: null }));
let near: Stop | null = null;
let available = false;
let previousHeading: number | null = null;
let nearX = 0,
  nearZ = 0;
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

function prompt(label: Prompt) {
  if (useRoutePrompt.getState().label !== label) useRoutePrompt.setState({ label });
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
    r.released = null;
    previousHeading = null;
    prompt(null);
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
    aligned = 0;
    useForkliftDriveStore.getState().setInReach(null);
  }
  const t = r.phase === 'board' ? Math.min(1, r.elapsed / 0.8) : 1;
  const aim = t * t * (3 - 2 * t);
  look.y += heading - previousHeading + aimYaw * (aim - aligned);
  look.x += aimPitch * (aim - aligned);
  aligned = aim;
  previousHeading = heading;
  camera.quaternion.setFromEuler(look);
  r.rider(p, eye);
  prompt(
    r.phase === 'opening' || r.phase === 'exit'
      ? 'exit'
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
