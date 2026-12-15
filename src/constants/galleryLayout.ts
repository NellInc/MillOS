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
];

export function clearGallery(x: number, z: number, r = 0.44) {
  if (!(Math.abs(x) <= 21.28 - r && z >= 14.88 + r && z <= 25.2 - r)) return false;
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
  dz = Math.max(-11, Math.min(11, dz));
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.12);
  if (!Number.isFinite(steps)) return;
  for (let i = 0; i < steps; i++) {
    const x = p.x + dx / steps,
      z = p.z + dz / steps;
    if (clearGallery(x, p.z)) p.x = x;
    if (clearGallery(p.x, z)) p.z = z;
  }
}
