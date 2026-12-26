/**
 * THE VALLEY WALK (art entry E9): one step-free loop of paths past the village,
 * the canal, the meadow, the wheat, the windmill, the farm, the lake and the mill.
 *
 * Most of it was here already. `VALLEY_WALK_PATHS` closes the gaps, where a walk
 * stopped short in the grass; `VALLEY_WALK` is the whole way round as a visitor's
 * feet take it; `WALK_POSTS` stand so that from each the next can be seen.
 *
 * The valley road is the only road here with lorries on it. The loop crosses it at
 * one place, a zebra by the Meadow stop, and never enters the yards. The side road to
 * the station it crosses twice: by the lake walk's zebra (D-047) and, south of the
 * bus stop, by a second one like it.
 *
 * Pure numbers, metres, world x / z. Every path runs along an axis, so
 * `createWorldRealm` can cut them round one another.
 */
import { artOn } from '../runtime/artSwitches';
import type { RealmPath, RealmPoint } from './publicRealmLayout';

/** The towpath's own fingerpost by the footbridge (`CANAL_VERGE.finger`). */
const CANAL_FINGER = { x: -133.76, z: -47.1 } as const;

const path = (start: RealmPoint, end: RealmPoint, width = 1.8): RealmPath => ({
  start,
  end,
  width,
});

/** The side road's second zebra, square to its bend. `railwayRoadCrossing` cuts and paints it. */
export const STATION_MOUTH_WALK = {
  start: [33.9, 0, 150],
  end: [33.9, 0, 159.6],
  width: 1.5,
} satisfies {
  start: [number, number, number];
  end: [number, number, number];
  width: number;
};

/** Where feet cross the valley road, kerb to kerb: behind the coach at its stand (z 174 to 182). */
export const VALLEY_ZEBRA = { minX: 12, maxX: 28, z: 171, halfWidth: 1.2 } as const;

/** From the mill's front fence to the pavement by the side road. */
// ART finPaving: it stopped 40 cm short, in the earth; 90.4 goes when finPaving is on for good.
export const MILL_FENCE_WALK = path([34.3, artOn('finPaving') ? 89.2 : 90.4], [34.3, 95.09]);

/** Bound gravel between brick margins, like the Meadow walk. */
export const VALLEY_WALK_PATHS: readonly RealmPath[] = [
  // Round the south end of the canal, from the towpath to the pond's ring.
  path([-155.3, 82], [-155.3, 109.2]),
  path([-154.4, 108.3], [-136, 108.3]),
  // Over the meadow, from the ring to the Meadow stop.
  path([-125, 119.6], [-125, 160.9]),
  path([-124.1, 160], [-21.1, 160]),
  path([-22, 160.9], [-22, 175.9]),
  path([-21.1, 175], [-3.2, 175]),
  // The zebra's two kerbs, either side of the lamp at (10.48, 172.17).
  path([9.2, 171.4], [12, 171.4], 3.2),
  path([28.95, 169.8], [28.95, 178.1], 1.9),
  // Through the gap in the hedge, and up the field side to the wheat.
  path([29.9, 177], [49.6, 177]),
  path([48.7, 176.1], [48.7, 142.4]),
  path([49.6, 143.2], [57.3, 143.2], 1.6),
  path([56.5, 144], [56.5, 149.1], 1.6),
  path([57.3, 148.2], [65.4, 148.2]),
  // From the windmill's track round the barn to the farmhouse, and on to the lake.
  // The shoulder of the barn court is paved as far as x 74.05.
  path([74.06, 128.4], [83.8, 128.4]),
  path([83.05, 127.5], [83.05, 115.7], 1.5),
  path([94.2, 112], [97.3, 112], 1.7),
  MILL_FENCE_WALK,
  // Behind the bus shelter, over the side road's mouth and down to the hedge gap.
  path([31.8, 136.09], [31.8, 150.85], 1.3),
  path([32.45, 150.2], [34.65, 150.2], 1.3),
  path([34.1, 158.81], [34.1, 176.1], 1.5),
  // From the office walk to the pond.
  path([-91.3, 119.8], [-91.3, 114.3]),
  path([-92.2, 115.2], [-114.6, 115.2]),
  // The last hand's breadth of grass before each ramp of the canal crossing.
  path([-137, -87], [-137, -86.7], 2.2),
  path([-153, -87], [-153, -86.7], 2.2),
  // Past the café's table, which stands on the court's own way out.
  path([-109.5, 98.3], [-109.5, 96.9], 1),
];

const ring = (cx: number, cz: number, rx: number, rz: number, from: number, to: number) => {
  const n = Math.ceil(Math.abs(to - from) / 0.2);
  return Array.from({ length: n + 1 }, (_, i): RealmPoint => {
    const a = from + ((to - from) * i) / n;
    return [cx + rx * Math.cos(a), cz + rz * Math.sin(a)];
  });
};

/** The way round, from the village street's fingerpost and back to it. */
export const VALLEY_WALK: readonly RealmPoint[] = [
  [-178.2, 19],
  [-178.2, 12],
  [-155.3, 12],
  [-155.3, 108.3],
  [-135.6, 108.3],
  // The pond's ring, west and south.
  ...ring(-125, 105, 11.1, 14, Math.PI - 0.24, Math.PI / 2),
  [-125, 160],
  [-22, 160],
  [-22, 175],
  [9.6, 175],
  [9.6, 171],
  [28.95, 171],
  [28.95, 177],
  [48.7, 177],
  [48.7, 143.2],
  [56.5, 143.2],
  [56.5, 148.2],
  [67, 148.2],
  [67, 128],
  [75, 128],
  [76, 128.4],
  [83.05, 128.4],
  [83.05, 114.1],
  [85, 112.5],
  [93.3, 112],
  [97, 112],
  // The lake's own path, north about, to the walk that leaves it for the mill.
  ...ring(120, 120, 24.5, 19.5, Math.PI + 0.36, Math.PI * 2 - 1.25),
  ...ring(120, 100, 8, 8, 0.2, -Math.PI / 2),
  [99, 86.1],
  // Outside the mill's front fence, then the pavement and behind the bus shelter.
  [96, 87.4],
  [34.3, 87.4],
  [34.6, 95.5],
  [34.6, 135],
  [31.8, 135],
  [31.8, 150.2],
  [33.9, 150.2],
  [33.9, 159.6],
  [34.1, 160.4],
  [34.1, 177],
  // The one zebra again, homeward by Meadow Row and the office walk.
  [28.95, 177],
  [28.95, 171],
  [9.6, 171],
  [9.6, 175],
  [-2, 175],
  [-2, 121],
  [-91.3, 121],
  [-91.3, 115.2],
  ...ring(-125, 105, 14, 14, 0.8, -0.335),
  // Round the café's table, not through it.
  [-110.7, 99.75],
  [-109.65, 99.4],
  [-109.6, 97.5],
  [-108.5, 96.7],
  [-108, 95],
  [-108, 85],
  [-130, 85],
  [-130, 48.8],
  [-137, 48.8],
  [-137, -47.9],
  [-134.9, -47.9],
  // Over the canal by the ramps, and down the village side.
  [-134.5, -51],
  [-134.5, -88],
  [-137, -88],
  [-137, -54],
  [-153, -54],
  [-153, -88],
  [-155.3, -88],
  [-155.3, -59],
  [-177, -59],
  [-177, 10],
  [-178.2, 12],
  [-178.2, 19],
];

/** Metres round. */
export const VALLEY_WALK_LENGTH = VALLEY_WALK.slice(1).reduce(
  (sum, [x, z], i) => sum + Math.hypot(x - VALLEY_WALK[i][0], z - VALLEY_WALK[i][1]),
  0
);

/** Which way an arm points: north is -z. */
export type WalkBearing = 'N' | 'E' | 'S' | 'W';
export const WALK_BEARING_YAW: Readonly<Record<WalkBearing, number>> = {
  N: Math.PI,
  E: Math.PI / 2,
  S: 0,
  W: -Math.PI / 2,
};

export interface WalkPost {
  readonly x: number;
  readonly z: number;
  readonly arms: readonly (readonly [WalkBearing, string])[];
  /** A fingerpost that stood here before the walk did; it is not drawn again. */
  readonly already?: true;
}
const post = (x: number, z: number, ...arms: WalkPost['arms']): WalkPost => ({ x, z, arms });

/**
 * The fingerposts, in the order the walk meets them, each beside the path at a
 * turning. The words are painted signs: English, never translated.
 */
export const WALK_POSTS: readonly WalkPost[] = [
  post(-173, 14.1, ['E', 'MEADOW'], ['N', 'LOCK']), // by the arch of the passage
  post(-156.7, 9.7, ['W', 'VILLAGE'], ['S', 'MEADOW'], ['N', 'CANAL']),
  post(-154, 47, ['N', 'VILLAGE'], ['S', 'MEADOW']),
  post(-156.6, 109.8, ['N', 'VILLAGE'], ['E', 'POND']),
  post(-126.4, 120.9, ['W', 'CANAL'], ['S', 'MEADOW'], ['E', 'LOCK']),
  post(-123.5, 161.4, ['N', 'POND'], ['E', 'BUS STOP']),
  post(-75, 161.4, ['W', 'POND'], ['E', 'BUS STOP']),
  post(-20.6, 161.3, ['W', 'POND'], ['S', 'BUS STOP']),
  post(-23.4, 176.3, ['N', 'MEADOW'], ['E', 'BUS STOP']),
  post(-0.6, 173.6, ['W', 'MEADOW'], ['E', 'BUS STOP'], ['N', 'POND']),
  post(6.8, 172.8, ['W', 'MEADOW ROW'], ['E', 'WHEAT']),
  post(36, 178.5, ['W', 'BUS STOP'], ['E', 'WHEAT'], ['N', 'STATION']),
  post(47.4, 175.6, ['W', 'BUS STOP'], ['N', 'WHEAT']),
  post(47.4, 144.4, ['S', 'BUS STOP'], ['E', 'WINDMILL']),
  post(63.4, 147, ['W', 'WHEAT'], ['E', 'WINDMILL']),
  post(65.1, 128.9, ['S', 'WHEAT'], ['E', 'LAKE']),
  post(83.2, 129.7, ['W', 'WINDMILL'], ['N', 'LAKE']),
  post(95.2, 113.5, ['W', 'FARM'], ['E', 'LAKE']),
  post(111.6, 100.2, ['W', 'FARM'], ['N', 'MILL']),
  post(98.9, 89.1, ['E', 'LAKE'], ['W', 'MILL']),
  post(66, 89.3, ['E', 'LAKE'], ['W', 'BUS STOP']),
  post(35.8, 92.6, ['E', 'LAKE'], ['S', 'BUS STOP']),
  post(32.95, 99.4, ['N', 'LAKE'], ['S', 'BUS STOP']),
  // The stop's own green post says LAKE and WHEAT too (`exterior/fingerPost.ts`).
  // ART finForecourt: the second post, four metres from it, goes when finForecourt is on for good.
  artOn('finForecourt')
    ? { x: 28.85, z: 131.35, arms: [], already: true }
    : post(32.95, 133, ['W', 'BUS STOP'], ['N', 'LAKE'], ['S', 'WHEAT']),
  post(33, 149, ['N', 'MILL'], ['S', 'WHEAT']),
  post(35.2, 161.6, ['N', 'MILL'], ['S', 'BUS STOP']),
  post(0.4, 119.3, ['S', 'BUS STOP'], ['W', 'POND']),
  post(-46.8, 122.7, ['E', 'BUS STOP'], ['W', 'POND']),
  post(-90, 113.9, ['E', 'BUS STOP'], ['W', 'POND']),
  post(-113, 117, ['E', 'MEADOW ROW'], ['N', 'LOCK'], ['S', 'MEADOW']),
  post(-109.6, 87.4, ['S', 'POND'], ['W', 'LOCK']),
  post(-131.9, 86.3, ['E', 'POND'], ['N', 'LOCK']),
  post(-131.6, 47, ['S', 'POND'], ['W', 'LOCK'], ['N', 'VILLAGE']),
  post(-135.3, 33, ['S', 'LOCK'], ['N', 'VILLAGE']),
  post(-135.3, 1.5, ['S', 'LOCK'], ['N', 'VILLAGE']),
  post(-135.3, -36, ['S', 'LOCK'], ['N', 'VILLAGE']),
  { x: CANAL_FINGER.x, z: CANAL_FINGER.z, arms: [], already: true },
  post(-133.2, -56, ['S', 'LOCK'], ['N', 'VILLAGE']),
  post(-133.2, -85.5, ['S', 'LOCK'], ['W', 'VILLAGE']),
  post(-156.8, -86.8, ['E', 'LOCK'], ['S', 'VILLAGE']),
  post(-156.8, -61.4, ['N', 'LOCK'], ['W', 'VILLAGE']),
  post(-173.9, -57.2, ['E', 'LOCK'], ['S', 'VILLAGE']),
  post(-175, -34, ['W', 'CHURCH'], ['N', 'LOCK'], ['S', 'MEADOW']),
  post(-176.4, -0.6, ['W', 'TOWN HALL'], ['N', 'LOCK'], ['S', 'MEADOW']), // beside the street lamp
];

/** Benches at the best views: middle, and the way a sitter faces. */
export const WALK_BENCHES = [
  { id: 'canal', x: -145.6, z: 109.9, yaw: Math.PI },
  { id: 'meadow', x: -72, z: 161.6, yaw: Math.PI },
  { id: 'wheat', x: 60.4, z: 146.4, yaw: 0 },
  { id: 'drainage-mill', x: -166, z: -60.8, yaw: Math.PI },
] as const;

/** The two boards with the walk's map: middle, and the way they face. */
export const WALK_BOARDS = [
  { id: 'village', x: -172.95, z: 15.75, yaw: -Math.PI / 2 },
  { id: 'meadow-stop', x: 1.6, z: 176.75, yaw: Math.PI },
] as const;

/**
 * Field gates across the walk, each hooked open along the path's edge, with a stile
 * beside it. The way through is the gateway: nobody has to climb.
 * `x` is the fence line, `gate` the clear opening, `hinge` the post the leaf hangs on,
 * `stile` the stile's middle and `rails` the runs of fence that fill the line.
 */
export const WALK_GATES = [
  {
    id: 'hedge',
    x: 30.73,
    gate: [175.95, 178],
    hinge: 178,
    stile: 175.3,
    // Into the clipped hedge's end on either side.
    rails: [
      [174.2, 174.82],
      [178, 179.4],
    ],
  },
  { id: 'field', x: 52.6, gate: [142.2, 144.15], hinge: 142.2, stile: 141.5, rails: [[139, 141]] },
] as const;
export const GATE_LEAF = 1.8;

/** The striped poles with amber globes at the valley zebra's two kerbs. */
export const WALK_BEACONS: readonly RealmPoint[] = [
  [11.6, 169.4],
  [28.4, 169.4],
];

/** The open leaf lies just outside the opening: +1 beyond its far post, -1 before its near one. */
export const leafSide = (gate: readonly [number, number], hinge: number): 1 | -1 =>
  hinge === gate[1] ? 1 : -1;

const around = (id: string, x: number, z: number, halfX: number, halfZ = halfX) => ({
  id: `valley-walk-${id}`,
  minX: x - halfX,
  maxX: x + halfX,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});
/** What of it stops a walker. */
export const VALLEY_WALK_SOLIDS = [
  ...WALK_POSTS.filter((p) => !p.already).map((p, i) => around(`post-${i}`, p.x, p.z, 0.09)),
  ...WALK_BENCHES.map(({ id, x, z, yaw }) => {
    const side = Math.abs(Math.sin(yaw)) > 0.5;
    return around(`bench-${id}`, x, z, side ? 0.28 : 0.92, side ? 0.92 : 0.28);
  }),
  ...WALK_BOARDS.map(({ id, x, z, yaw }) => {
    const side = Math.abs(Math.sin(yaw)) > 0.5;
    return around(`board-${id}`, x, z, side ? 0.1 : 0.78, side ? 0.78 : 0.1);
  }),
  ...WALK_BEACONS.map(([x, z], i) => around(`beacon-${i}`, x, z, 0.09)),
  ...WALK_GATES.flatMap(({ id, x, gate, hinge, stile, rails }) => [
    ...gate.map((z, i) => around(`${id}-gatepost-${i}`, x, z, 0.09)),
    around(
      `${id}-leaf`,
      x + GATE_LEAF / 2,
      hinge + leafSide(gate, hinge) * 0.06,
      GATE_LEAF / 2,
      0.05
    ),
    around(`${id}-stile`, x, stile, 0.35, 0.55),
    ...rails.map(([from, to], i) =>
      around(`${id}-rails-${i}`, x, (from + to) / 2, 0.08, (to - from) / 2)
    ),
  ]),
];
