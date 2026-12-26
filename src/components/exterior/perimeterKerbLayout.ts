import { WORLD_REALM_PATHS, type RealmPath } from '../../constants/publicRealmLayout';
import { MILLOS_TERRAIN_REGIONS, signedDistanceToShape } from '../terrain/splatMapGenerator';
import { TerrainChannel } from '../terrain/terrainTypes';
import { FIELD_GATE_CROSSING } from '../../constants/branLayout';
import { artOn } from '../../runtime/artSwitches';

/**
 * THE KERB ALONG THE SITE HARDSTANDING'S EDGE.
 *
 * The perimeter hardstanding (`MILLOS_TERRAIN_REGIONS[0]`, x +/-100, z +/-90)
 * used to fade into the grass over a 3.5 m soft splat edge, which the art judge
 * read as a ~150 px airbrushed band with no kerb. A real yard stops at a
 * kerb. The splat edge is now a step, and this strip is laid over what the
 * splat's bilinear filter still leaves of a ramp: one texel, 1.09 m on medium
 * (512 over 560 m) and 0.55 m on high and ultra, and on which side of the edge
 * it falls depends on where the texel centres land. Measured on the real
 * splat: [-1.02, +0.08] m on the x edges and [-0.86, +0.23] m on the z edges
 * at 512, [-0.20, +0.35] and [-0.04, +0.51] at 1024. The section below covers
 * the union, which is why the flush channel is wide and mostly on the paving
 * side; `perimeterKerbLayout.test.ts` re-measures it.
 *
 * Section, outward from the paving: a flush concrete edge channel from
 * `channelInner` to `kerbInner`, then a raised kerb to `kerbOuter`, all in
 * metres from the edge line. Grass meets the kerb's back face. Low (256) keeps
 * a ~2 m ramp that no sensible kerb covers; it is the tier with no relief maps
 * and no height blend, and is left as a gradient by design.
 *
 * GAPS ARE DERIVED, NOT PLACED. The kerb breaks wherever the ground just
 * outside the edge is something other than grass - another splat region (the
 * truck yard, roads, verges, the corner apron), an authored yard plane the
 * splat does not paint (`PERIMETER_KERB_EXTRA_PAVING`) - and wherever a path
 * crosses the edge (`PERIMETER_KERB_CROSSINGS`, plus the public realm's own
 * `WORLD_REALM_PATHS`). `perimeterKerbLayout.test.ts` re-reads the paths from
 * `FactoryExterior.tsx` so a path added there without a gap fails.
 *
 * Working if the yard ends at a hard concrete line with grass behind it, and
 * no road or footpath runs into a kerb.
 */

export const PERIMETER_KERB_SECTION = {
  /** Paving side of the edge channel, metres from the edge (negative = inside). */
  channelInner: -1.08,
  /** Where the channel meets the raised kerb. */
  kerbInner: 0.3,
  /** The kerb's back face, which the grass meets. */
  kerbOuter: 0.56,
  /** World Y of the channel's top: just proud of the terrain datum (-0.02). */
  channelTop: 0.012,
  /** World Y of the kerb's top: a 12-15 cm upstand. */
  kerbTop: 0.13,
  /** World Y the blocks are bedded to, below the terrain. */
  base: -0.14,
} as const;

/** Shortest run worth building, metres. */
const MIN_RUN = 2;
const STEP = 0.25;
/** How far outside the edge the "is this grass" probe looks, metres. */
const PROBE_OUT = 1;
/** Clear space either side of a crossing path, beyond its own half-width. */
const CROSSING_MARGIN = 1;

/**
 * Footpaths and roads in `FactoryExterior.tsx` that meet the perimeter edge,
 * in world X/Z. The test parses that file and fails on any crossing missing.
 */
export const PERIMETER_KERB_CROSSINGS: readonly RealmPath[] = [
  // West walk out to the front-pond and canal paths.
  { start: [-95, 85], end: [-128.75, 85], width: 3 },
  // Path to the lake.
  { start: [95, 85], end: [120, 92], width: 2.5 },
  // Path to the east pond, from the yard's corner (end: `EAST_POND_APPROACH`).
  { start: [100, -85], end: [108.2, -80], width: 1.8 },
  // The farm's way in to the bran chute, through its field gate (ART B24).
  ...(artOn('B24') ? [FIELD_GATE_CROSSING] : []),
  // No parking-lot road: it ran into the south-east corner and stopped there.
  // The railway road (D-047) that replaced it passes 2.1 m outside the
  // corner and 0.7 m outside the south kerb, so the kerb runs unbroken.
];

/**
 * Hardstanding the splat does not paint: the receiving yard plane in
 * `TruckBay.tsx` (the shipping yard's 60 x 60 m plane turned half a
 * revolution), which runs over the perimeter's north edge.
 */
export const PERIMETER_KERB_EXTRA_PAVING = [
  { minX: -30, maxX: 30, minZ: -110, maxZ: -50 },
] as const;

export type KerbSide = 'east' | 'west' | 'north' | 'south';

/** One straight kerb run. `from`/`to` run along the edge's own axis. */
export interface PerimeterKerbRun {
  readonly side: KerbSide;
  /** The edge line: x for east/west, z for north/south. */
  readonly line: number;
  /** +1 if outward is the positive axis, -1 if negative. */
  readonly outward: 1 | -1;
  readonly from: number;
  readonly to: number;
  /** Where the raised kerb starts and stops, when not with its channel (a corner). */
  readonly kerbFrom?: number;
  readonly kerbTo?: number;
}

const perimeter = MILLOS_TERRAIN_REGIONS[0];

/** The kerbed hardstanding's edge lines. */
export const PERIMETER_KERB_RECT = (() => {
  if (perimeter.channel !== TerrainChannel.ASPHALT || perimeter.shape.type !== 'rect') {
    throw new Error('perimeterKerb: MILLOS_TERRAIN_REGIONS[0] is no longer the perimeter rect');
  }
  const { x, z, width, height } = perimeter.shape;
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - height / 2, maxZ: z + height / 2 };
})();

const distanceToPath = (x: number, z: number, path: RealmPath): number => {
  const dx = path.end[0] - path.start[0];
  const dz = path.end[1] - path.start[1];
  const t = Math.max(
    0,
    Math.min(1, ((x - path.start[0]) * dx + (z - path.start[1]) * dz) / (dx * dx + dz * dz))
  );
  return Math.hypot(x - path.start[0] - t * dx, z - path.start[1] - t * dz);
};

/** True where the ground beyond the edge at (x, z) is grass, and nothing crosses. */
export function kerbWanted(
  x: number,
  z: number,
  outX: number,
  outZ: number,
  crossings: readonly RealmPath[] = [...PERIMETER_KERB_CROSSINGS, ...WORLD_REALM_PATHS]
): boolean {
  const px = x + outX * PROBE_OUT;
  const pz = z + outZ * PROBE_OUT;
  for (const region of MILLOS_TERRAIN_REGIONS) {
    if (region === perimeter || region.channel === TerrainChannel.GRASS) continue;
    if (signedDistanceToShape(px, pz, region.shape) <= (region.edgeSoftness ?? 0) + STEP) {
      return false;
    }
  }
  for (const paving of PERIMETER_KERB_EXTRA_PAVING) {
    if (
      px >= paving.minX - STEP &&
      px <= paving.maxX + STEP &&
      pz >= paving.minZ - STEP &&
      pz <= paving.maxZ + STEP
    ) {
      return false;
    }
  }
  for (const path of crossings) {
    const clear = path.width / 2 + CROSSING_MARGIN;
    if (distanceToPath(x, z, path) <= clear || distanceToPath(px, pz, path) <= clear) return false;
  }
  return true;
}

const runsAlong = (
  side: KerbSide,
  line: number,
  outward: 1 | -1,
  start: number,
  end: number,
  crossings?: readonly RealmPath[]
): PerimeterKerbRun[] => {
  const runs: PerimeterKerbRun[] = [];
  const vertical = side === 'east' || side === 'west';
  let runStart: number | null = null;
  const close = (at: number) => {
    if (runStart !== null && at - runStart >= MIN_RUN) {
      runs.push({ side, line, outward, from: runStart, to: at });
    }
    runStart = null;
  };
  const count = Math.round((end - start) / STEP);
  for (let i = 0; i <= count; i += 1) {
    const along = start + i * STEP;
    const wanted = vertical
      ? kerbWanted(line, along, outward, 0, crossings)
      : kerbWanted(along, line, 0, outward, crossings);
    if (wanted && runStart === null) runStart = along;
    if (!wanted) close(along - STEP);
  }
  close(end);
  return runs;
};

/**
 * Every kerb run around the perimeter. The east/west runs carry the corners
 * (they extend past the north/south lines to the kerb's outer face); the
 * north/south channels stop at the east/west channels' paving side, and their
 * raised kerbs run on to the east/west kerbs' front faces (`kerbRunBoxes`), so
 * the upstand turns the corner unbroken and no two blocks share a top face.
 */
export function buildPerimeterKerbRuns(crossings?: readonly RealmPath[]): PerimeterKerbRun[] {
  const { minX, maxX, minZ, maxZ } = PERIMETER_KERB_RECT;
  const { kerbOuter, channelInner } = PERIMETER_KERB_SECTION;
  const runs = [
    ...runsAlong('east', maxX, 1, minZ - kerbOuter, maxZ + kerbOuter, crossings),
    ...runsAlong('west', minX, -1, minZ - kerbOuter, maxZ + kerbOuter, crossings),
    ...runsAlong('south', maxZ, 1, minX - channelInner, maxX + channelInner, crossings),
    ...runsAlong('north', minZ, -1, minX - channelInner, maxX + channelInner, crossings),
  ];
  // finPaving: the two lorry yards that stand out past the fence have the same kerb.
  return artOn('finPaving') ? [...runs.flatMap(meetTruckYard), ...truckYardKerbRuns()] : runs;
}

/** Half the poured lorry yards' width, and how far out they end. */
const TRUCK_YARD = { x: 30, end: 110 } as const;
/**
 * Where the way in from the front gate crosses the front line, and the kerb stops: at the
 * brick path and the fork beside it (B23, `PATH_FORK`), or at the walk that was there before
 * (`MILL_FENCE_WALK`). From `channelEast` the flush channel runs on before the fork's bricks.
 */
const FRONT_PATH = artOn('B23')
  ? { west: 30.87, channelEast: 32.95, east: 35.26 }
  : { west: 33.38, channelEast: 35.22, east: 35.22 }; // goes when B23 is on for good

/** Bring a perimeter run up to the lorry yard's kerb, and up to the brick path. */
function meetTruckYard(run: PerimeterKerbRun): PerimeterKerbRun[] {
  if (run.side !== 'north' && run.side !== 'south') return [run];
  const face = TRUCK_YARD.x + PERIMETER_KERB_SECTION.kerbInner;
  const near = (value: number) => Math.abs(Math.abs(value) - face) < 0.6;
  const { channelEast, east } = FRONT_PATH;
  if (run.side === 'south' && run.to > 0) {
    // What there is between the yard and the path, `truckYardKerbRuns` lays.
    if (run.to < east) return [];
    if (run.from > east && run.from < east + 5)
      return [{ ...run, from: channelEast, kerbFrom: east }];
  }
  return [{ ...run, from: near(run.from) ? face : run.from, to: near(run.to) ? -face : run.to }];
}

/**
 * The kerbs round the two lorry yards, the front one's laid out and the back one's the
 * same turned half round. They stop where the lorries' ways leave the yard: the road,
 * and the tongue of tarmac a trailer lines up on. The front gate's path runs beside
 * the east kerb and crosses none of it.
 */
function truckYardKerbRuns(): PerimeterKerbRun[] {
  const { x, end } = TRUCK_YARD;
  const { channelInner, kerbInner, kerbOuter } = PERIMETER_KERB_SECTION;
  const inner = PERIMETER_KERB_RECT.maxZ;
  const front: PerimeterKerbRun[] = [
    ...([1, -1] as const).map(
      (outward): PerimeterKerbRun => ({
        side: outward > 0 ? 'east' : 'west',
        line: outward * x,
        outward,
        // The path's bricks cross the corner east of the front yard.
        from: inner + (outward > 0 ? 0 : channelInner),
        to: end + kerbOuter,
        kerbFrom: inner + kerbOuter,
        kerbTo: end + kerbOuter,
      })
    ),
    ...(
      [
        [-x - channelInner, -3.75, -x - kerbInner, -3.75],
        [3.75, 11.8, 3.75, 11.8],
        [28.2, x + channelInner, 28.2, x + kerbInner],
      ] as const
    ).map(
      ([from, to, kerbFrom, kerbTo]): PerimeterKerbRun => ({
        side: 'south',
        line: end,
        outward: 1,
        from,
        to,
        kerbFrom,
        kerbTo,
      })
    ),
  ];
  const turned = { east: 'west', west: 'east', south: 'north', north: 'south' } as const;
  // The front line is kerbed from the yard's corner to the way in. The brick path (B23)
  // bends in over the channel's place, so there only the upstand runs up to it.
  const toPath: PerimeterKerbRun = {
    side: 'south',
    line: inner,
    outward: 1,
    from: x + kerbInner,
    to: artOn('B23') ? x + kerbInner + 0.02 : FRONT_PATH.west,
    kerbFrom: x + kerbInner,
    kerbTo: FRONT_PATH.west,
  };
  return [
    ...front,
    toPath,
    ...front.map(
      (run): PerimeterKerbRun => ({
        side: turned[run.side],
        line: -run.line,
        outward: run.outward > 0 ? -1 : 1,
        from: -run.to,
        to: -run.from,
        kerbFrom: -run.kerbTo!,
        kerbTo: -run.kerbFrom!,
      })
    ),
  ];
}

/** A run's two blocks as world-space boxes: centre and size, for instancing. */
export function kerbRunBoxes(run: PerimeterKerbRun): {
  channel: { centre: [number, number, number]; size: [number, number, number] };
  kerb: { centre: [number, number, number]; size: [number, number, number] };
} {
  const { channelInner, kerbInner, kerbOuter, channelTop, kerbTop, base } = PERIMETER_KERB_SECTION;
  const { minX, maxX } = PERIMETER_KERB_RECT;
  const corner = 1e-6;
  const turnsCorner = run.side === 'north' || run.side === 'south';
  // A north/south kerb that reaches a corner runs on to the side kerb's face.
  const kerbFrom =
    run.kerbFrom ??
    (turnsCorner && run.from <= minX - channelInner + corner ? minX - kerbInner : run.from);
  const kerbTo =
    run.kerbTo ??
    (turnsCorner && run.to >= maxX + channelInner - corner ? maxX + kerbInner : run.to);
  const block = (inner: number, outer: number, top: number, from: number, to: number) => {
    const along = (from + to) / 2;
    const length = to - from;
    const across = run.line + (run.outward * (inner + outer)) / 2;
    const width = outer - inner;
    const centreY = (top + base) / 2;
    const height = top - base;
    return run.side === 'east' || run.side === 'west'
      ? {
          centre: [across, centreY, along] as [number, number, number],
          size: [width, height, length] as [number, number, number],
        }
      : {
          centre: [along, centreY, across] as [number, number, number],
          size: [length, height, width] as [number, number, number],
        };
  };
  return {
    channel: block(channelInner, kerbInner, channelTop, run.from, run.to),
    kerb: block(kerbInner, kerbOuter, kerbTop, kerbFrom, kerbTo),
  };
}

/**
 * Whether world (x, z) lies inside the mill perimeter hardstanding, its
 * concrete edge channel and raised kerb (`PERIMETER_KERB_SECTION.kerbOuter`),
 * or the receiving-yard extra paving, expanded by `margin` metres.
 */
export function inPerimeterKerbFootprint(x: number, z: number, margin = 0): boolean {
  const reach = PERIMETER_KERB_SECTION.kerbOuter + margin;
  if (
    x >= PERIMETER_KERB_RECT.minX - reach &&
    x <= PERIMETER_KERB_RECT.maxX + reach &&
    z >= PERIMETER_KERB_RECT.minZ - reach &&
    z <= PERIMETER_KERB_RECT.maxZ + reach
  ) {
    return true;
  }
  if (
    artOn('finPaving') &&
    Math.abs(x) <= TRUCK_YARD.x + reach &&
    Math.abs(z) >= PERIMETER_KERB_RECT.maxZ &&
    Math.abs(z) <= TRUCK_YARD.end + reach
  ) {
    return true;
  }
  for (const paving of PERIMETER_KERB_EXTRA_PAVING) {
    if (
      x >= paving.minX - margin &&
      x <= paving.maxX + margin &&
      z >= paving.minZ - margin &&
      z <= paving.maxZ + margin
    ) {
      return true;
    }
  }
  return false;
}
