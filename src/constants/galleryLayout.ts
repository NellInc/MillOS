import { artOn } from '../runtime/artSwitches';
import { SITE_LAYOUT } from './siteLayout';

export const GALLERY_DECK_TOP = SITE_LAYOUT.datum.mezzanine - 0.15;

// Through car. The gate in the north rail is between two original posts.
// The 70 mm gap to the edge of the slab is bridged at deck level.
export const LIFT_X = 16;
export const LIFT_Z = SITE_LAYOUT.factory.zones.sifting - 7.16;
export const LIFT_HALF_ENTRY = 0.68;
export const LIFT_WELL = {
  id: 'sifter-gallery-lift',
  minX: LIFT_X - 1.44,
  maxX: LIFT_X + 1.44,
  minY: 0,
  maxY: GALLERY_DECK_TOP + 3.45,
  minZ: LIFT_Z - 1.74,
  maxZ: LIFT_Z + 1.61,
} as const;

/** The upper call station on its own post inside the rail, west of the gate (B19). */
export const CALL_POST_ON = artOn('B19');
export const CALL_POST = { x: LIFT_X - 1, z: LIFT_Z + 2.24, half: 0.17 } as const;

// Only the guided transfer may enter the well. Keep the side pockets and
// rear screen solid even with the lower leaves fully withdrawn.
export const LIFT_JAMBS = [
  { ...LIFT_WELL, id: 'lift-west', maxX: LIFT_X - LIFT_HALF_ENTRY },
  { ...LIFT_WELL, id: 'lift-east', minX: LIFT_X + LIFT_HALF_ENTRY },
  { ...LIFT_WELL, id: 'lift-back', minZ: LIFT_WELL.maxZ - 0.19, maxY: GALLERY_DECK_TOP },
];
// No floor spawn behind a closed landing door, even when the car is upstairs.
export const LIFT_GATE = {
  ...LIFT_WELL,
  id: 'lift-gate',
  minX: LIFT_X - LIFT_HALF_ENTRY,
  maxX: LIFT_X + LIFT_HALF_ENTRY,
};

// South observation bay. The opening, the desk and the step-free floor
// share their coordinates with the rendered joinery and the aiming box.
export const CONTROL_ROOM = {
  x: 10.75,
  z: 25.5,
  width: 5.5,
  depth: 4.6,
  door: 9.42,
  halfDoor: 0.9,
  deskHalf: 2.4,
  wing: 1.52,
  seatZ: 2.34,
  deskFront: 2.54,
  deskRear: 3.55,
};
const room = CONTROL_ROOM;
// Plan envelopes of the mounted craft. Include hoses, trolley handles and
// each complete moving sifter bay (all three deck apertures are inside).
// The perimeter limit follows the inside of the guardrail placards.
const fittings: [number, number, number, number][] = [
  ...SITE_LAYOUT.machines.sifters.flatMap(
    ({ position: [x, , z] }): [number, number, number, number][] => [
      [x - 2.54, x + 2.54, z - 2.54, z + 2.54],
      [x - 3.64, x - 2.82, z - 3.66, z - 3.26],
    ]
  ),
  [-20.05, -19.55, 16.03, 16.47],
  [19.55, 20.05, 16.03, 16.47],
  [-13.4, -13, 14.8, 15.41],
  [-10.7, -9.65, 14.8, 15.44],
  [-5.5, -4.42, 14.7, 15.43],
  [-1.19, -0.41, 14.8, 15.4],
  [4.41, 4.79, 14.7, 15.23],
  [8.91, 9.95, 14.8, 15.44],
  [-13.35, -11.85, 16.08, 16.82],
  [1.85, 3.35, 16.08, 16.82],
  [-7.82, -6.18, 19.18, 20.02],
  [6.18, 7.82, 19.18, 20.02],
  [-7.62, -5.98, 21.45, 22.25],
  [-13.09, -12.05, 24.44, 25.08],
  [-7.77, -6.23, 24.37, 25.07],
  [-2.39, -2.01, 24.58, 25.07],
  [1.55, 2.12, 24.56, 25],
  [4, 4.69, 24.49, 25.07],
  [6.23, 7.77, 24.37, 25.07],
  [11.61, 11.99, 24.58, 25.07],
  ...(CALL_POST_ON
    ? [
        [
          CALL_POST.x - CALL_POST.half,
          CALL_POST.x + CALL_POST.half,
          CALL_POST.z - 0.14,
          CALL_POST.z + 0.14,
        ] as [number, number, number, number],
      ]
    : []),
];

/**
 * The way down at the west end, filled in by the spiral stair while it stands
 * (`stores/galleryStair.ts`, art report B20). `take` carries a step that has left
 * the deck; `stands` says a spot off the deck is a tread somebody was standing on.
 */
export const gallerySteps: {
  take: ((p: { x: number; z: number }, dx: number, dz: number) => boolean) | null;
  stands: ((x: number, z: number) => boolean) | null;
} = { take: null, stands: null };

export function clearGallery(x: number, z: number, r = 0.44) {
  if (gallerySteps.stands?.(x, z)) return true;
  if (z > 25.2 - r) {
    if (z < room.z + 0.16 + r && Math.abs(x - room.door) > room.halfDoor - r) return false;
    if (Math.abs(x - room.x) > room.width / 2 - 0.14 - r || z > room.z + room.depth - 0.14 - r)
      return false;
    if (Math.hypot(Math.abs(x - room.x) - room.wing, z - room.z - room.seatZ) < 0.435 + r)
      return false;
    const dx = Math.max(0, Math.abs(x - room.x) - room.deskHalf);
    const dz = Math.max(0, room.z + room.deskFront - z, z - room.z - room.deskRear);
    if (dx * dx + dz * dz < r * r) return false;
  } else if (!(Math.abs(x) <= 21.28 - r && z >= 14.88 + r)) return false;
  for (const [left, right, north, south] of fittings) {
    const dx = Math.max(left - x, 0, x - right),
      dz = Math.max(north - z, 0, z - south);
    if (dx * dx + dz * dz < r * r) return false;
  }
  return true;
}

// A deliberately separate floor: walking under this deck, even at the
// same XZ as the lift's upper landing, must never snap a visitor upstairs.
export function walkGallery(p: { x: number; z: number }, dx: number, dz: number) {
  dx = Math.max(-43, Math.min(43, dx));
  dz = Math.max(-16, Math.min(16, dz));
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.12);
  if (!Number.isFinite(steps)) return;
  for (let i = 0; i < steps; i++) {
    if (gallerySteps.take?.(p, dx / steps, dz / steps)) continue;
    const x = p.x + dx / steps,
      z = p.z + dz / steps;
    if (clearGallery(x, p.z)) p.x = x;
    if (clearGallery(p.x, z)) p.z = z;
  }
}
