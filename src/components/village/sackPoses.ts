/**
 * Where the mill's sacks rest in the village (finShops). A full sack does not stand up on
 * its own: it lies on its side, or it stands on its end and leans on something. Whichever
 * it does, it touches the ground along a line or a face, never at a point.
 */
import * as THREE from 'three';
import { END_SQUARE } from './square/endSquare';
import { getMillSackGeometry } from '../../utils/millSack';

export interface RestingSack {
  /** The middle of what it stands on, village metres. */
  readonly x: number;
  readonly z: number;
  /** The way its printed face looks, radians from +z. */
  readonly yaw: number;
  /** Lying flat; else it stands and leans back by `lean`. */
  readonly lean?: number;
  /** The height of what it stands on. */
  readonly on?: number;
}
/** A shop's sack: 16 kg of flour, not the mill's own pallet size. */
export const SHOP_SACK = 0.72;

const _v = new THREE.Vector3();

/** The sack's place: its own frame lies flat with its length along z. */
export function sackAtRest({ x, z, yaw, lean, on = 0 }: RestingSack, size = SHOP_SACK) {
  const place = new THREE.Matrix4().makeRotationY(yaw);
  // Up on its end with the face to the front, then back against whatever is behind.
  if (lean !== undefined) place.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - lean));
  place.scale(new THREE.Vector3(size, size, size));
  const corners = getMillSackGeometry('strong').getAttribute('position');
  let low = Infinity;
  for (let i = 0; i < corners.count; i++)
    low = Math.min(low, _v.fromBufferAttribute(corners, i).applyMatrix4(place).y);
  return place.setPosition(x, on - low, z);
}

/** Two on the market's setts that hold each other up. */
export const MARKET_SACKS: readonly RestingSack[] = [
  { x: 8.74, z: 3.0, yaw: Math.PI / 2 + 0.1, lean: 0.09 },
  { x: 9.02, z: 3.07, yaw: Math.PI / 2 - 0.12, lean: 0.33 },
];
/** At the baker's one lies on the duckboard and one leans on the fruit stand behind it. */
export const BAKER_SACKS: readonly RestingSack[] = [
  // endSquare: its foot is to the street, so that somebody coming to the door reads it.
  { x: 16.74, z: 4.88, yaw: (END_SQUARE ? -1 : 1) * (Math.PI / 2) - 0.07, on: 0.064 },
  { x: 17.08, z: 5.06, yaw: -Math.PI / 2 - 0.1, lean: 0.24 },
];
