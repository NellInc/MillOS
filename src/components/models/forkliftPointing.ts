import * as THREE from 'three';
import { useUIStore } from '../../stores/uiStore';
import { forkliftPoint } from '../../utils/forkliftPoint';

/**
 * Who is pointing at a forklift (art entry B8). From above it is the mouse; on
 * foot it is whatever the player looks straight at, near enough to read.
 */
const POINTED_RADIUS_METRES = 1.7;
const LOOKED_AT_RADIUS_METRES = 0.95;
const ON_FOOT_REACH_METRES = 12;
/** The middle of the cab over the floor. */
const MIDDLE_METRES = 1.1;

/**
 * Whether a point `x`, `y` of the picture (-1 to 1 each way) lies within
 * `radius` metres of something drawn at `atX`, `atY`, `distance` away.
 */
export function pointsWithin(
  x: number,
  y: number,
  atX: number,
  atY: number,
  radius: number,
  distance: number,
  fovDegrees: number,
  aspect: number
): boolean {
  if (!(distance > 0)) return false;
  const half = distance * Math.tan((fovDegrees * Math.PI) / 360);
  return Math.hypot((atX - x) * half * aspect, (atY - y) * half) <= radius;
}

const middle = new THREE.Vector3();

/**
 * Whether its name is shown this frame. `hovered` is the browser's last word,
 * which a mouse that lies still never takes back as the truck drives on, so
 * the pointer has to be over it still.
 */
export function forkliftNameShown(
  id: string,
  at: THREE.Vector3,
  state: { camera: THREE.Camera; pointer?: { x: number; y: number } },
  hovered: boolean
): boolean {
  if (forkliftPoint.selectedId === id) return true;
  const onFoot = useUIStore.getState().fpsMode;
  if (!onFoot && !hovered) return false;
  const { camera, pointer } = state;
  middle.set(at.x, at.y + MIDDLE_METRES, at.z);
  const distance = camera.position.distanceTo(middle);
  if (onFoot && distance > ON_FOOT_REACH_METRES) return false;
  middle.project(camera);
  if (!(middle.z < 1)) return false;
  const lens = camera as THREE.PerspectiveCamera;
  return pointsWithin(
    onFoot ? 0 : (pointer?.x ?? 0),
    onFoot ? 0 : (pointer?.y ?? 0),
    middle.x,
    middle.y,
    onFoot ? LOOKED_AT_RADIUS_METRES : POINTED_RADIUS_METRES,
    distance,
    lens.fov ?? 50,
    lens.aspect ?? 1.78
  );
}
