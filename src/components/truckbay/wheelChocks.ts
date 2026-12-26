/**
 * Small things at the lorries' way in (art entry finYard): the chocks and the backs of signs.
 *
 * Where a docked lorry's chocks lie: hard against the tread, one ahead of
 * and one behind the back pair on either side. They are read from the wheels the lorry is
 * drawn with, so a chock can never lie beside no wheel.
 *
 * The flour lorry is always at the shipping dock and the grain tipper at the receiving dock,
 * which is the same group turned half a revolution. Dock metres, the dock face at z 0.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { LORRY_CAB } from './lorryCabShape';
import { TRUCK_WHEEL_LAYOUT } from './OptimizedTruckBay';
import { TIPPER_WHEEL_LAYOUT } from './tipperBody';
import { DOCK_BUMPER_FACE_Z, TRAILER_REAR_OVERHANG } from './truckController';

/** From the wheel's middle to the chock's, where its hollow face meets a 0.58 m tyre. */
export const CHOCK_REACH = 0.355;
/** The dock group's own origin, and the end of the thin slab the trailer's back pair stands on. */
const DOCK_ORIGIN_Z = 50;
const SLAB = { end: 4.1, top: 0.02 };
/**
 * Where a chock waits for the next lorry: this far from the bay's middle, 0.8 m out from the
 * trailer's side. No lorry's way in or out comes within half a metre (`finYard` test).
 */
export const CHOCK_WAITS = 2.1;
const DOCKED_Z = DOCK_BUMPER_FACE_Z + TRAILER_REAR_OVERHANG + 0.02 - DOCK_ORIGIN_Z;

export interface ChockSpot {
  readonly position: [number, number, number];
  readonly rotation: number;
  /** Its waiting place, metres along its own x from where it holds the wheel. */
  readonly waits: number;
}

function spots(layout: readonly (readonly [number, number, number, ...unknown[]])[], x: number) {
  const rows = [...new Set(layout.map(([, , z]) => z))].sort((a, b) => a - b).slice(0, 2);
  const chock = (side: number, z: number, rotation: number): ChockSpot => ({
    position: [side * x, z < SLAB.end ? SLAB.top : 0, z],
    rotation,
    // Turned half round, its own x points the other way.
    waits: side * Math.cos(rotation) * (CHOCK_WAITS - x),
  });
  // The wedge's low edge points along +z, so the one behind stands as made.
  return [-1, 1].flatMap((side) => [
    chock(side, DOCKED_Z + rows[0] - CHOCK_REACH, 0),
    chock(side, DOCKED_Z + rows[1] + CHOCK_REACH, Math.PI),
  ]);
}

const AT_THE_WHEELS = {
  shipping: spots(TRUCK_WHEEL_LAYOUT, 1.38),
  // ART D4: its cab wheels stand closer in, and the tipper's back pair is on the same axles.
  receiving: spots(TIPPER_WHEEL_LAYOUT, artOn('D4') ? LORRY_CAB.track : 1.38),
};

// ART finYard: these typed places go when finYard is on for good; the flour lorry has no wheel there.
const TYPED: readonly ChockSpot[] = [10, 11].flatMap((z) =>
  [-1.5, 1.5].map(
    (x): ChockSpot => ({ position: [x, 0, z], rotation: z === 10 ? 0 : Math.PI, waits: 0.5 })
  )
);

export const WHEEL_CHOCK_SPOTS: Readonly<Record<'shipping' | 'receiving', readonly ChockSpot[]>> =
  artOn('finYard') ? AT_THE_WHEELS : { shipping: TYPED, receiving: TYPED };

/** The back of a small post sign, its middle at 0: a plate, two channels and a clamp on each. */
export function signBackGeometry(): THREE.BufferGeometry {
  const parts = [new THREE.BoxGeometry(0.79, 0.59, 0.012).translate(0, 0, 0)];
  for (const y of [-0.18, 0.18]) {
    parts.push(new THREE.BoxGeometry(0.7, 0.05, 0.03).translate(0, y, -0.02));
    parts.push(new THREE.BoxGeometry(0.16, 0.036, 0.025).translate(0, y, -0.058));
  }
  const back = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  back.name = 'post-sign-back';
  return back;
}
