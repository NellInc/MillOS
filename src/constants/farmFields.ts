/**
 * THE FARM'S FIELDS (art entry finFields): the corn closed by its hedges, and the
 * pasture behind the barn closed by the track's rails, two hedges and a fence.
 *
 * Pure numbers in world x / z, read by the hedges (`LandscapeDressing`), the walking
 * solids, the planting, the rails (`farmFieldCraft`) and the corn's ground
 * (`wheatSoil`). The valley walk comes in by its own gate, along the corn's north
 * headland and up the farm track.
 */
import { artOn } from '../runtime/artSwitches';

type XZ = readonly [x: number, z: number];
export interface FieldLine {
  readonly start: XZ;
  readonly end: XZ;
}
export interface FieldHedge extends FieldLine {
  readonly height: number;
  readonly width: number;
}
const hedge = (start: XZ, end: XZ, height = 1.6, width = 1.6): FieldHedge => ({
  start,
  end,
  height,
  width,
});

/** Round the corn from the walk's gate, sunwise backwards, and round the pasture. */
const CLOSED: readonly FieldHedge[] = [
  hedge([53, 144.6], [51, 161], 1.6, 1.5),
  hedge([51, 161], [53, 180], 1.6, 1.5),
  hedge([53, 180], [70.5, 181]),
  hedge([79.5, 181], [98, 180]),
  hedge([98, 180], [99, 163]),
  hedge([99, 163], [97.6, 148.8]),
  // Behind the walk's bench, from the stile to the farm track.
  hedge([53.6, 140.2], [58.4, 141.2], 1.45, 1.4),
  hedge([58.4, 141.2], [64.3, 145.4], 1.45, 1.4),
  // Between the corn and the pasture, and the pasture's far side.
  hedge([70.2, 148.7], [97.6, 148.8], 1.45, 1.4),
  hedge([97.6, 148.8], [97, 132], 1.6, 1.5),
];

// ART finFields: these six go when finFields is on for good.
const OPEN: readonly FieldHedge[] = [
  // Crop field: the actual corn occupies x57..93, z148..176. Keep a broad
  // opening to the barn at the north, and a 9 m service gate to the south.
  hedge([53, 144], [51, 161], 1.15, 1.5),
  hedge([51, 161], [53, 180], 1.15, 1.5),
  hedge([53, 180], [70.5, 181], 1.15, 1.5),
  hedge([79.5, 181], [98, 180], 1.15, 1.5),
  hedge([98, 180], [99, 163], 1.15, 1.5),
  hedge([99, 163], [97, 145], 1.15, 1.5),
];
const ON = artOn('finFields');
export const FARM_HEDGES = ON ? CLOSED : OPEN;

/** Post and rail: both sides of the farm track, and the pasture's end by the barn. */
export const TRACK_RAILS: readonly FieldLine[] = [
  { start: [64.7, 145.6], end: [64.7, 136.6] },
  { start: [64.7, 133.4], end: [64.7, 130.6] },
  { start: [69.3, 148], end: [69.3, 131.9] },
];
/** The sheep's own fence (G4) closes this side when they are there. */
export const PASTURE_RAILS: readonly FieldLine[] = artOn('G4')
  ? []
  : [
      { start: [69.3, 131.9], end: [77.35, 131.9] },
      { start: [80.85, 131.9], end: [97, 131.9] },
    ];

export interface FieldGate {
  /** The post it hangs on. */
  readonly hinge: XZ;
  /** Turn of the leaf from +x, towards -z. */
  readonly yaw: number;
  readonly length: number;
  /** The post it shuts against. */
  readonly latch: XZ;
}
const PASTURE_GATE: FieldGate = {
  hinge: [77.35, 131.9],
  yaw: 0.42,
  length: 3.4,
  latch: [80.85, 131.9],
};
/** Each stands off its latch by more than a body's width, so no field is shut to a walker. */
export const FIELD_GATES: readonly FieldGate[] = [
  // The combine's way out to the south field: one leaf shut, the other half open.
  { hinge: [71.2, 181], yaw: 0, length: 4, latch: [75.2, 181] },
  { hinge: [78.9, 181], yaw: Math.PI + 0.5, length: 3.6, latch: [75.2, 181] },
  // The corn's corner by the track, folded back along the hedge.
  { hinge: [69.6, 149.75], yaw: 0, length: 3.5, latch: [65.2, 149.75] },
  ...(artOn('G4') ? [] : [PASTURE_GATE]),
];

/** The corn's own ground, out to the hedges; short of the walk along the north headland. */
export const CORN_GROUND: readonly XZ[] = [
  [52.6, 150.2],
  [57.6, 150.2],
  [58.6, 149.4],
  [97.4, 149.4],
  [98.6, 163],
  [97.6, 179.6],
  [79.5, 180.6],
  [70.5, 180.6],
  [53.3, 179.6],
  [51.4, 161],
];
/** Whether a place lies on ground that is worked, not grazed. Always false with the switch off. */
export function onCornGround(x: number, z: number): boolean {
  if (!ON || x < 51 || x > 99 || z < 149 || z > 181) return false;
  let inside = false;
  for (let i = 0, j = CORN_GROUND.length - 1; i < CORN_GROUND.length; j = i++) {
    const [ax, az] = CORN_GROUND[i],
      [bx, bz] = CORN_GROUND[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

const lineSolids = (id: string, lines: readonly FieldLine[]) =>
  lines.map(({ start, end }, i) => ({ id: `${id}-${i}`, start, end, width: 0.16 }));
/** What of it stops a walker, besides the hedges. */
export const FARM_FIELD_SOLIDS = ON
  ? [
      ...lineSolids('track-rail', TRACK_RAILS),
      ...lineSolids('pasture-rail', PASTURE_RAILS),
      ...lineSolids(
        'field-gate',
        FIELD_GATES.map(({ hinge, yaw, length }) => ({
          start: hinge,
          end: [hinge[0] + Math.cos(yaw) * length, hinge[1] - Math.sin(yaw) * length] as const,
        }))
      ),
    ]
  : [];
