import { Euler, type Camera, type PerspectiveCamera } from 'three';
import { create } from 'zustand';
import { walkingPace } from '../utils/walkingPace';
import { GALLERY_DECK_TOP, LIFT_X, LIFT_Z, walkGallery } from '../constants/galleryLayout';

type Label = 'liftUp' | 'liftDown' | 'ascending' | 'descending' | 'liftHeld' | null;
export const useLiftPrompt = create<{ label: Label }>(() => ({ label: null }));
function prompt(label: Label) {
  if (useLiftPrompt.getState().label !== label) useLiftPrompt.setState({ label });
}

// Disembark far enough past the inside of the guardrail for a full 1.5 m turn.
const LANDING_OFFSET = 2.94;

function ease(t: number, from: number, to: number) {
  const u = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}

// One visitor, one camera owner. The mill can be paused for free inspection:
// like walking, this runs on navigation delta, never on the production rate.
// The drill cannot issue trips. Finish a trip already in hand at its landing;
// the lift supplies no route to the emergency egress verifier.
class GalleryLift {
  installed = false;
  reduced = false;
  drill = false;
  upstairs = false;
  moving = false;
  height = 0;
  lower = 0;
  upper = 0;
  private look = new Euler(0, 0, 0, 'YXZ');
  private t = 0;
  private x = 0;
  private z = 0;
  private eye = 0;
  private near = 0;
  private camera: Camera | null = null;

  private project(camera: Camera | null) {
    if (this.camera === camera) return;
    const last = this.camera as PerspectiveCamera | null;
    if (last?.isPerspectiveCamera && last.near !== this.near) {
      last.near = this.near;
      last.updateProjectionMatrix();
    }
    this.camera = camera;
    const view = camera as PerspectiveCamera | null;
    if (view?.isPerspectiveCamera) {
      this.near = view.near;
      view.near = Math.min(this.near, 0.16);
      view.updateProjectionMatrix();
    }
  }

  reset() {
    this.project(null);
    this.upstairs = this.moving = false;
    this.height = this.lower = this.upper = this.t = 0;
    prompt(null);
  }

  private atLanding(camera: Camera, eye: number) {
    const p = camera.position;
    const ahead = (p.z - LIFT_Z) * (this.upstairs ? 1 : -1);
    return (
      Math.abs(p.x - LIFT_X) <= 1.03 &&
      ahead >= 1.8 &&
      ahead <= 3.38 &&
      Math.abs(p.y - eye - this.height) < 0.07
    );
  }

  request() {
    if (this.moving) return true;
    if (!this.installed || this.drill || !this.camera || !this.atLanding(this.camera, this.eye))
      return false;
    this.x = this.camera.position.x;
    this.z = this.camera.position.z;
    this.t = 0;
    this.moving = true;
    prompt(this.upstairs ? 'descending' : 'ascending');
    return true;
  }

  walk(camera: Camera, strafe: number, forward: number, sprint: boolean, dt: number) {
    if (!this.upstairs || this.moving) return;
    const distance = Math.hypot(strafe, forward);
    if (!distance) return;
    const yaw = this.look.setFromQuaternion(camera.quaternion).y;
    const pace = (walkingPace(camera.position.x, camera.position.z, sprint) * dt) / distance;
    const x = Math.sin(yaw),
      z = Math.cos(yaw);
    walkGallery(
      camera.position,
      (strafe * z - forward * x) * pace,
      (-forward * z - strafe * x) * pace
    );
  }

  /** true owns the entire player pose, including both thresholds. */
  carry(camera: Camera, eye: number, delta: number, driving = false) {
    if (!this.installed || driving) {
      if (this.camera) this.reset();
      return false;
    }
    if (!this.moving) {
      const near = this.atLanding(camera, eye);
      this.eye = eye;
      this.project(near || this.upstairs ? camera : null);
      prompt(!near ? null : this.drill ? 'liftHeld' : this.upstairs ? 'liftDown' : 'liftUp');
      return false;
    }
    // The landing and car doors travel together. Centre before boarding,
    // stand clear while they close, and roll straight through at the far end.
    const t = (this.t = this.reduced ? 12 : this.t + Math.min(0.1, Math.max(0, delta)));
    const enter = ease(t, 0.8, 2.95);
    const first = ease(t, 0, 0.75) - ease(t, 3, 3.75);
    const travel = ease(t, 3.8, 8.2);
    const last = ease(t, 8.25, 9) - ease(t, 11.25, 12);
    const exit = ease(t, 9.05, 11.2);
    const side = this.upstairs ? -1 : 1;
    this.lower = this.upstairs ? last : first;
    this.upper = this.upstairs ? first : last;
    this.height = GALLERY_DECK_TOP * (this.upstairs ? 1 - travel : travel);
    const align = ease(t, 0, 0.75);
    const start = this.z + (LIFT_Z - side * LANDING_OFFSET - this.z) * align;
    camera.position.set(
      this.x + (LIFT_X - this.x) * align,
      eye + this.height,
      start + (LIFT_Z - start) * enter + side * LANDING_OFFSET * exit
    );
    if (t >= 12) {
      this.upstairs = !this.upstairs;
      this.moving = false;
      prompt(null);
    }
    return true;
  }
}

export const galleryLift = new GalleryLift();
export const requestGallery = () => galleryLift.request();
