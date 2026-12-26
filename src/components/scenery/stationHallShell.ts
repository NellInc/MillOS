import {
  HALL_BAY,
  HALL_DOOR,
  HALL_FLOOR,
  HALL_SHELL,
  sidePanes,
  WAITING_DOOR,
  WING_SASH,
  WING_SASHES,
  type HallOpening,
} from '../../constants/stationHallLayout';
import type { RailwayGeometry, V3 } from './railwayGeometry';

/**
 * Riverside Station's walls as walls (art entry F6). The building used to be
 * solid boxes with glass laid on them; these are the same outer faces, a
 * quarter of a metre thick, with a hole behind every pane and at every door.
 */

type Rect = readonly [a0: number, a1: number, y0: number, y1: number];

/** The parts of a wall that are left once its openings are cut. */
export function wallAround(
  [a0, a1, y0, y1]: Rect,
  openings: readonly HallOpening[]
): [number, number, number, number][] {
  const inside = openings.filter((o) => o.a1 > a0 && o.a0 < a1 && o.y1 > y0 && o.y0 < y1);
  const cuts = [a0, a1, ...inside.flatMap((o) => [o.a0, o.a1])]
    .filter((a) => a >= a0 && a <= a1)
    .sort((a, b) => a - b);
  const pieces: [number, number, number, number][] = [];
  for (let i = 1; i < cuts.length; i++) {
    const [from, to] = [cuts[i - 1], cuts[i]];
    if (to - from < 1e-6) continue;
    const mid = (from + to) / 2;
    let y = y0;
    for (const o of inside
      .filter((opening) => opening.a0 < mid && opening.a1 > mid)
      .sort((a, b) => a.y0 - b.y0)) {
      if (o.y0 > y + 1e-6) pieces.push([from, to, y, o.y0]);
      y = Math.max(y, o.y1);
    }
    if (y < y1 - 1e-6) pieces.push([from, to, y, y1]);
  }
  return pieces;
}

type Span = (min: V3, max: V3) => void;

/** `wallAround` standing up: between two planes, along z (`x`) or along x (`z`). */
export function raiseWall(
  span: Span,
  normal: 'x' | 'z',
  near: number,
  far: number,
  rect: Rect,
  openings: readonly HallOpening[]
): void {
  for (const [a0, a1, y0, y1] of wallAround(rect, openings)) {
    if (normal === 'x') span([near, y0, a0], [far, y1, a1]);
    else span([a0, y0, near], [a1, y1, far]);
  }
}

const doorway = (z: number, half: number, top: number): HallOpening => ({
  a0: z - half,
  a1: z + half,
  y0: HALL_FLOOR,
  y1: top,
});
const fanlight: HallOpening = {
  a0: HALL_DOOR.z - 0.65,
  a1: HALL_DOOR.z + 0.65,
  y0: HALL_DOOR.lightBottom,
  y1: HALL_DOOR.lightTop,
};
const way = doorway(HALL_DOOR.z, HALL_DOOR.half, HALL_DOOR.top);
/** Every opening of a side, for the outer skin, the lining and the daylight. */
export const HALL_OPENINGS = {
  street: [...sidePanes('street'), way, fanlight],
  platform: [
    ...sidePanes('platform'),
    way,
    fanlight,
    doorway(WAITING_DOOR.z, WAITING_DOOR.half, WAITING_DOOR.top),
  ],
  bay: sidePanes('bay'),
  south: sidePanes('south'),
} as const satisfies Record<string, readonly HallOpening[]>;

export const sashOpening = (at: number): HallOpening => ({
  a0: at - WING_SASH.half,
  a1: at + WING_SASH.half,
  y0: WING_SASH.bottom,
  y1: WING_SASH.top,
});

interface ShellBatches {
  brick: RailwayGeometry;
  render: RailwayGeometry;
  paint: RailwayGeometry;
}
interface ShellColours {
  wingBrick: string;
  brick: string;
  render: string;
  green: string;
  stone: string;
}

const SKIN = 0.15;

/** Stands in for the solid wing, plinth, hall and cross gable of `buildBuilding`. */
export function buildStationShell(
  b: ShellBatches,
  c: ShellColours,
  levels: { ground: number; plinthTop: number; wingEaves: number; wingMinZ: number }
): void {
  const { minX, maxX, southZ, wingZ, eaves } = HALL_SHELL;
  const { ground, plinthTop, wingEaves, wingMinZ } = levels;
  const brick = (colour: string) => (min: V3, max: V3) => void b.brick.span(min, max, colour);
  const render: Span = (min, max) => void b.render.span(min, max, c.render);
  const green: Span = (min, max) => void b.paint.span(min, max, c.green);
  const low = HALL_FLOOR - 0.03;

  // ---- The brick wing: a solid core, with a recess behind each sash. --------
  const { depth } = WING_SASH;
  const wing = brick(c.wingBrick);
  const on = (side: (typeof WING_SASHES)[number]['side']) =>
    WING_SASHES.filter((sash) => sash.side === side).map((sash) => sashOpening(sash.at));
  const thick = 0.2;
  wing(
    [minX - 0.1 + thick + depth, ground, wingMinZ + thick + depth],
    [maxX + 0.1 - thick - depth, wingEaves, wingZ]
  );
  raiseWall(
    wing,
    'x',
    minX - 0.1,
    minX - 0.1 + thick,
    [wingMinZ, wingZ, ground, wingEaves],
    on('street')
  );
  raiseWall(
    wing,
    'x',
    maxX + 0.1 - thick,
    maxX + 0.1,
    [wingMinZ, wingZ, ground, wingEaves],
    on('platform')
  );
  raiseWall(
    wing,
    'z',
    wingMinZ,
    wingMinZ + thick,
    [minX - 0.1 + thick, maxX + 0.1 - thick, ground, wingEaves],
    on('north')
  );
  // The band and lid that closed the solid wing, over the recesses.
  wing([minX - 0.1, wingEaves - 0.02, wingMinZ], [maxX + 0.1, wingEaves, wingZ]);
  b.paint.span(
    [minX - 0.16, plinthTop, wingMinZ - 0.06],
    [minX - 0.1, plinthTop + 0.14, wingZ],
    c.stone
  );
  b.paint.span(
    [maxX + 0.1, plinthTop, wingMinZ - 0.06],
    [maxX + 0.16, plinthTop + 0.14, wingZ],
    c.stone
  );
  b.paint.span(
    [minX - 0.1, plinthTop, wingMinZ - 0.06],
    [maxX + 0.1, plinthTop + 0.14, wingMinZ],
    c.stone
  );
  // The wall between the wing and the station master's office.
  render([minX, low, wingZ - 0.01], [maxX, eaves, wingZ + SKIN]);

  // ---- The hall: a floor on a solid plinth, and brick to sill height. -------
  const plinth = brick(c.brick);
  plinth([minX - 0.1, ground, wingZ], [maxX + 0.1, low, southZ + 0.1]);
  const { front, minZ, maxZ } = HALL_BAY;
  for (const [outer, inner, openings] of [
    [minX - 0.1, minX + SKIN, HALL_OPENINGS.street],
    [maxX + 0.1, maxX - SKIN, HALL_OPENINGS.platform],
  ] as const) {
    const street = outer < inner;
    // The street wall stands back where the gable's bay opens off the hall.
    const runs = street
      ? ([
          [wingZ, minZ],
          [maxZ, southZ],
        ] as const)
      : ([[wingZ, southZ]] as const);
    const near = Math.min(outer, inner);
    const far = Math.max(outer, inner);
    for (const [z0, z1] of runs) {
      raiseWall(plinth, 'x', near, far, [z0, z1, low, plinthTop], openings);
      const face = street ? minX : maxX;
      raiseWall(
        render,
        'x',
        Math.min(face, inner),
        Math.max(face, inner),
        [z0, z1, plinthTop + 0.12, eaves],
        openings
      );
      const band = street ? minX - 0.16 : maxX + 0.16;
      raiseWall(
        green,
        'x',
        Math.min(band, inner),
        Math.max(band, inner),
        [z0, z1, plinthTop, plinthTop + 0.12],
        openings
      );
    }
  }
  plinth([minX - 0.1, low, southZ - SKIN], [maxX + 0.1, plinthTop, southZ + 0.1]);
  green([minX - 0.16, plinthTop, southZ - SKIN], [maxX + 0.16, plinthTop + 0.12, southZ + 0.16]);
  raiseWall(
    render,
    'z',
    southZ - SKIN,
    southZ,
    [minX, maxX, plinthTop + 0.12, eaves],
    HALL_OPENINGS.south
  );

  // ---- The cross gable's bay. ------------------------------------------------
  plinth([front - 0.1, ground, minZ], [minX - 0.1, low, maxZ]);
  plinth([front - 0.1, low, minZ], [front + SKIN, plinthTop, maxZ]);
  green([front - 0.16, plinthTop, minZ - 0.06], [front + SKIN, plinthTop + 0.12, maxZ + 0.06]);
  raiseWall(
    render,
    'x',
    front,
    front + SKIN,
    [minZ, maxZ, plinthTop + 0.12, HALL_BAY.openTop + 0.1],
    HALL_OPENINGS.bay
  );
  for (const [z0, z1] of [
    [minZ, minZ + SKIN],
    [maxZ - SKIN, maxZ],
  ]) {
    plinth([front + SKIN, low, z0], [minX + SKIN, plinthTop, z1]);
    // Proud of the outer face only.
    const north = z0 === minZ;
    green(
      [front + SKIN, plinthTop, north ? z0 - 0.06 : z0 + 0.02],
      [minX, plinthTop + 0.12, north ? z1 - 0.02 : z1 + 0.06]
    );
    render([front + SKIN, plinthTop + 0.12, z0], [minX + SKIN, HALL_BAY.openTop + 0.1, z1]);
  }
  // Solid over the bay's own ceiling, up to the eaves.
  render([front, HALL_BAY.openTop + 0.1, minZ], [minX + SKIN, eaves, maxZ]);
}
