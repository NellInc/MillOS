/**
 * Every lamp on the valley's traffic (art entry D7) in one draw: head and tail
 * lamps after dark, and at any hour the brakes, the flashers and the reversing
 * lamp. They give light, so they are plain bright faces, not lit surfaces.
 */
import * as THREE from 'three';
import type { VehicleKind, VehiclePose } from '../../simulation/vehicles/valleyTraffic';
import { artOn } from '../../runtime/artSwitches';
import { CAR_FITTINGS } from './carDetails';
import { TRACTOR_LAMPS } from './farmTractor';
import { CAR_PLANS } from './valleyCars';

type Lamp = readonly [x: number, y: number, z: number, w: number, h: number];
interface LampSet {
  readonly heads: readonly Lamp[];
  readonly tails: readonly Lamp[];
  /** Only the cars flash and light up to reverse. */
  readonly car: boolean;
}
const pair = ([x, y, z, w, h]: Lamp): Lamp[] => [
  [x, y, z, w, h],
  [-x, y, z, w, h],
];
const carLamps = (kind: keyof typeof CAR_PLANS): LampSet => {
  const { head, tail } = CAR_PLANS[kind].lamps;
  // ART D9: round lamps for good, and the square faces go, when D9 is on for good.
  if (artOn('D9')) {
    const { head: round, tail: red } = CAR_FITTINGS[kind];
    const [x, y, r] = round;
    return {
      heads: pair([x, y, head[2] + 0.024, r * 0.92, r * 0.92]),
      tails: pair([red[0], red[1], tail[2] - 0.012, red[2] * 0.82, red[3] * 0.46]),
      car: true,
    };
  }
  return { heads: pair(head), tails: pair(tail), car: true };
};
const LAMPS: Readonly<Record<VehicleKind, LampSet>> = {
  sedan: carLamps('sedan'),
  hatchback: carLamps('hatchback'),
  suv: carLamps('suv'),
  pickup: carLamps('pickup'),
  tractor: { heads: pair(TRACTOR_LAMPS.head), tails: pair(TRACTOR_LAMPS.tail), car: false },
  bicycle: {
    heads: [[0, 0.84, 1.19, 0.03, 0.03]],
    tails: [[0, 0.68, -0.04, 0.022, 0.03]],
    car: false,
  },
};
/** Two heads, two tails, two flashers a side of which one side shows, one reversing lamp. */
export const LAMPS_EACH = 7;

const HEAD = new THREE.Color(2.6, 2.25, 1.6);
const TAIL = new THREE.Color(0.75, 0.035, 0.02);
const BRAKE = new THREE.Color(2.4, 0.1, 0.05);
const AMBER = new THREE.Color(2.3, 0.85, 0.05);
const WHITE = new THREE.Color(1.6, 1.6, 1.5);

export const lampFace = () =>
  artOn('D9')
    ? new THREE.CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2)
    : new THREE.BoxGeometry(2, 2, 1);
export const lampLight = () => new THREE.MeshBasicMaterial({ name: 'valley-lamps' });

const place = new THREE.Matrix4();
/** Writes one vehicle's lamps from slot `at` on, and gives the next free slot. */
export function writeLamps(
  mesh: THREE.InstancedMesh,
  at: number,
  kind: VehicleKind,
  pose: VehiclePose,
  body: THREE.Matrix4,
  dusk: number,
  flash: boolean
): number {
  const { heads, tails, car } = LAMPS[kind];
  const put = (x: number, y: number, z: number, w: number, h: number, colour: THREE.Color) => {
    place.makeScale(w, h, 0.03).setPosition(x, y, z).premultiply(body);
    mesh.setMatrixAt(at, place);
    mesh.setColorAt(at, colour);
    at += 1;
  };
  const night = dusk > 0.02 && !pose.parked;
  if (night) for (const [x, y, z, w, h] of heads) put(x, y, z + 0.005, w, h, HEAD);
  const brake = car && pose.braking && !pose.parked;
  if (night || brake)
    for (const [x, y, z, w, h] of tails) put(x, y, z - 0.005, w, h, brake ? BRAKE : TAIL);
  if (!car) return at;
  if (pose.signal && flash) {
    // Left is +x.
    const [hx, hy, hz, hw, hh] = heads[0];
    const [tx, ty, tz, tw, th] = tails[0];
    put(pose.signal * (hx + hw + 0.05), hy, hz - 0.02, 0.032, hh * 0.9, AMBER);
    put(pose.signal * tx, ty + th + 0.045, tz - 0.005, tw, 0.032, AMBER);
  }
  if (pose.reversing && !pose.parked) {
    const [tx, ty, tz, tw] = tails[0];
    put(tx - tw - 0.06, ty, tz - 0.005, 0.04, 0.04, WHITE);
  }
  return at;
}
