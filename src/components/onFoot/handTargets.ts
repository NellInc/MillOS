import * as THREE from 'three';
import { buildSafetyRails, EXIT_WALK_RAILING } from '../../constants/hallBarriers';
import { DOORS_OPEN, DOORWAY_IDS, DOORWAYS } from '../../simulation/doorways';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { FIRST_PERSON_RADIUS, walkingCollides } from '../../utils/firstPersonSpawn';
import { positionRegistry } from '../../utils/positionRegistry';
import type { WalkerNow } from '../../utils/walkRig';
import { findAimedInteractable, useAimedInteractableStore } from '../../utils/worldInteractables';
import { FORKLIFT_GRAB_HANDLE as HANDLE } from '../models/forkliftGuardGeometry';

/**
 * What a hand goes out to on foot (art entry H2): the thing the player is about
 * to use, or the barrier they have walked up to. Working if nothing is reached
 * for that E, a click or the next step would not touch.
 */
export type Hold = 'ledge' | 'rail' | 'face' | 'bar';
export interface HandTarget {
  hold: Hold;
  /** Where the palm goes, in the world. */
  at: THREE.Vector3;
  /** Into the surface; level, for what is taken hold of. */
  into: THREE.Vector3;
  /** Which way a bar runs, upward. */
  along: THREE.Vector3;
  /** Which hand: 0 left, 1 right. */
  side: 0 | 1;
}
export const newHandTarget = (): HandTarget => ({
  hold: 'face',
  at: new THREE.Vector3(),
  into: new THREE.Vector3(0, 0, 1),
  along: new THREE.Vector3(0, 1, 0),
  side: 1,
});

interface Rail {
  x: number;
  z: number;
  /** Half its length along x, and along z. */
  halfX: number;
  halfZ: number;
  /** From its middle line to where the palm comes down, on the near side; 0 for a tube. */
  near: number;
  top: number;
}
/** How near the body's middle must be to a rail to lean a hand on it, metres. */
const RAIL_REACH = 0.76;
/** From the eye to a forklift's handle; `PlayerPose.arrives` has the last word. */
const HANDLE_REACH = 0.85;
/** A hand reaches this far from the eye, level. */
const FACE_REACH = 0.72;
/** Things somebody walks up to and touches; nobody lays a hand on a colleague. */
const TOUCHED = new Set(['ringBell', 'controlRoom', 'inspectMachine']);

let rails: Rail[] | null = null;
const railsNow = (): Rail[] =>
  (rails ??= [
    ...buildSafetyRails().map(({ position: [x, y, z], scale: [w, h, d] }) => ({
      x,
      z,
      halfX: w > d ? w / 2 : 0,
      halfZ: d > w ? d / 2 : 0,
      near: 0.045,
      top: y + h / 2,
    })),
    ...[1, -1].map((end) => ({
      x: EXIT_WALK_RAILING.x,
      z: (end * (EXIT_WALK_RAILING.from + EXIT_WALK_RAILING.to)) / 2,
      halfX: 0,
      halfZ: (EXIT_WALK_RAILING.to - EXIT_WALK_RAILING.from) / 2,
      near: 0,
      top: 1.1,
    })),
  ]);

/** How far the solid thing straight ahead is, metres; beyond reach, Infinity. */
function faceAhead(x: number, z: number, dx: number, dz: number): number {
  for (let step = 0; step + FIRST_PERSON_RADIUS < FACE_REACH; step += 0.03)
    if (walkingCollides(x + dx * step, z + dz * step)) return step + FIRST_PERSON_RADIUS;
  return Infinity;
}

const _view = new THREE.Vector3();
const { clamp } = THREE.MathUtils;

/** Fills `out` and returns true when there is something to reach for. */
export function findHandTarget(
  camera: THREE.Camera,
  now: WalkerNow,
  /** The way the body faces: sine and cosine of its yaw. */
  sin: number,
  cos: number,
  out: HandTarget
): boolean {
  if (!now.grounded || now.climbing) return false;
  const { eye } = now;
  const floor = eye.y - now.eyeHeight;
  /** Which hand is nearer to a place `x`, `z` from the eye: the left is at +x of the body. */
  const nearer = (x: number, z: number): 0 | 1 => (x * cos - z * sin > 0.12 ? 0 : 1);

  const drive = useForkliftDriveStore.getState();
  // The plain truck of the Low setting has no handle.
  const handled = useGraphicsStore.getState().graphics.quality !== 'low';
  const cab = handled && drive.inReachId ? positionRegistry.get(drive.inReachId) : undefined;
  if (cab) {
    // The handle on its guard's front post, where the player faces it from that side.
    const dx = cab.dirX ?? 0;
    const dz = cab.dirZ ?? 1;
    const x = cab.x + dz * HANDLE.x + dx * HANDLE.z;
    const z = cab.z - dx * HANDLE.x + dz * HANDLE.z;
    const away = Math.hypot(x - eye.x, z - eye.z);
    const outside = (eye.x - cab.x) * dz - (eye.z - cab.z) * dx < HANDLE.x;
    if (outside && away < HANDLE_REACH && (x - eye.x) * sin + (z - eye.z) * cos > away * 0.45) {
      out.at.set(x, (cab.y ?? 0) + HANDLE.y, z);
      out.hold = 'bar';
      out.into.set((x - eye.x) / away, 0, (z - eye.z) / away);
      out.along.set(dx * HANDLE.lean, 1, dz * HANDLE.lean).normalize();
      out.side = 1;
      return true;
    }
  }

  const { prompt } = useAimedInteractableStore.getState();
  if (prompt && TOUCHED.has(prompt)) {
    camera.getWorldDirection(_view);
    const target = findAimedInteractable(eye, _view);
    if (target) {
      const height = clamp(eye.y - 0.42, floor + 0.95, floor + 1.4);
      if (target.casing) {
        // Its casing is a generous box; where a body stops is the machine itself.
        const level = Math.hypot(_view.x, _view.z);
        if (level < 0.3) return false;
        _view.set(_view.x / level, 0, _view.z / level);
        const away = faceAhead(eye.x, eye.z, _view.x, _view.z);
        if (away > FACE_REACH) return false;
        out.hold = 'face';
        out.at.set(eye.x + _view.x * away, height, eye.z + _view.z * away);
        // Machines stand square to the hall.
        const across = Math.abs(_view.x) > Math.abs(_view.z);
        out.into.set(across ? Math.sign(_view.x) : 0, 0, across ? 0 : Math.sign(_view.z));
        const right = 0.14;
        out.at.x -= out.into.z * right;
        out.at.z += out.into.x * right;
        out.side = 1;
        return true;
      }
      out.at.copy(target.centre);
      const x = out.at.x - eye.x;
      const z = out.at.z - eye.z;
      const away = Math.hypot(x, z);
      if (away > 0.3 && away - target.radius < FACE_REACH) {
        out.hold = 'face';
        out.into.set(x / away, 0, z / away);
        out.at.addScaledVector(out.into, -Math.min(target.radius, away - 0.3) * 0.8);
        out.side = nearer(x, z);
        return true;
      }
    }
  }

  if (DOORS_OPEN && floor < 1)
    for (const id of DOORWAY_IDS) {
      const door = DOORWAYS[id];
      if (!door.open) continue;
      const x = eye.x - door.foot[0];
      const z = eye.z - door.foot[2];
      if (Math.abs(x) > 2 || Math.abs(z) > 2) continue;
      const ds = Math.sin(door.yaw);
      const dc = Math.cos(door.yaw);
      const across = x * dc - z * ds;
      const away = x * ds + z * dc;
      // Outside, close, and facing it.
      if (away < 0.35 || away > 1.05 || Math.abs(across) > 0.7 || -(sin * ds + cos * dc) < 0.6)
        continue;
      const latch = (door.hung === 'left' ? 1 : -1) * door.width * 0.28;
      out.hold = 'face';
      out.at.set(
        door.foot[0] + dc * latch + ds * 0.05,
        door.foot[1] + 1.12,
        door.foot[2] - ds * latch + dc * 0.05
      );
      out.into.set(-ds, 0, -dc);
      out.side = nearer(out.at.x - eye.x, out.at.z - eye.z);
      return true;
    }

  if (now.speed > 0.75 || floor > 0.5) return false;
  for (const rail of railsNow()) {
    const nearX = clamp(eye.x, rail.x - rail.halfX, rail.x + rail.halfX);
    const nearZ = clamp(eye.z, rail.z - rail.halfZ, rail.z + rail.halfZ);
    const x = nearX - eye.x;
    const z = nearZ - eye.z;
    const away = Math.hypot(x, z);
    if (away > RAIL_REACH || away < 0.05) continue;
    const ahead = (x * sin + z * cos) / away;
    if (ahead < 0.45) continue;
    // A shoulder's breadth to the right, and on along the rail the way they face.
    const right = 0.17;
    out.at.set(
      clamp(nearX - cos * right, rail.x - rail.halfX, rail.x + rail.halfX),
      rail.top,
      clamp(nearZ + sin * right, rail.z - rail.halfZ, rail.z + rail.halfZ)
    );
    out.hold = rail.near ? 'ledge' : 'rail';
    out.into.set(x / away, 0, z / away);
    out.at.addScaledVector(out.into, -rail.near);
    out.side = 1;
    return true;
  }
  return false;
}
