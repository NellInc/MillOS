/**
 * Grass banks against the canal's back (finWater), as numbers.
 *
 * The canal is a trough of stone that stands 1.07 m out of a flat lawn, and 1.37 m
 * south of the lock. A canal held above its fields has earth heaped against it, so
 * here is the earth: from the back of the coping down to the lawn over some three
 * metres, round the closed south head, and round the river end, where it goes down
 * with the ground and leaves the stone standing clear as a wing wall.
 *
 * The bank stands wherever the paths and what stands on the grass leave room for it.
 * Beside the wharf, the landing, the lock keeper's terrace, the two ramps of the
 * footbridge, the paved walk under the east wall and the gardens by the overflow the
 * stone still stands bare, as a quay.
 *
 * Read by the mesh, by walking (`castleNavigation.ts`) and by the grass that stands
 * on it. No three.js: walking loads with the game's first file.
 */
import { artOn } from '../runtime/artSwitches';
import {
  CANAL_HALF_OUTER,
  CANAL_LEVELS,
  CANAL_LOCK_ON,
  CANAL_NORTH,
  CANAL_SOUTH,
  CANAL_X,
  canalOuterEdge,
  clipOutline,
  type PlanPoint,
} from './canalLockLayout';
import { SITE_LAYOUT } from './siteLayout';

/** Read once, when the page loads: walking and the mesh must agree. */
export const CANAL_BANKS_ON = artOn('finWater') && CANAL_LOCK_ON;

const LAWN = SITE_LAYOUT.datum.terrain;
/** The turf meets the wall this far under the coping's top: a stone's face shows above it. */
const TUCK = 0.17;
/** How far the toe goes under the ground, so the two never share a plane. */
const DIVE = 0.1;

/** A place along the top of a bank: its way out, how high, how wide, and its toe. */
export interface BankStation {
  x: number;
  z: number;
  nx: number;
  nz: number;
  top: number;
  wide: number;
  toe: number;
}
/** A height, a width or a toe at `s`, between `[s, value]` pairs. */
type Course = readonly (readonly [s: number, value: number])[];
function along(course: Course, s: number): number {
  let i = 1;
  while (i < course.length - 1 && course[i][0] < s) i++;
  const [s0, v0] = course[i - 1];
  const [s1, v1] = course[Math.min(i, course.length - 1)];
  const t = s1 === s0 ? 1 : Math.min(1, Math.max(0, (s - s0) / (s1 - s0)));
  return v0 + (v1 - v0) * t;
}

/** Metres between two stations on a straight. */
const STRIDE = 1.6;
/** Two faces that meet flatter than this are one rounded face; sharper is a corner. */
const ROUND = Math.cos((35 * Math.PI) / 180);

/**
 * Stations along the back of the stone. `turn` is 1 when outward is on the left hand
 * of somebody walking the points (north to south, that is the east), else -1. The courses
 * are read by metres from the first point; at an outward corner the bank fans round.
 */
function stations(
  points: readonly PlanPoint[],
  turn: 1 | -1,
  top: Course,
  wide: Course,
  toe: Course = [[0, LAWN]]
): BankStation[] {
  const out: BankStation[] = [];
  const edges = points.slice(1).map(([bx, bz], i) => {
    const [ax, az] = points[i];
    const length = Math.hypot(bx - ax, bz - az);
    return { length, nx: (turn * (bz - az)) / length, nz: (-turn * (bx - ax)) / length };
  });
  let s = 0;
  const put = (x: number, z: number, nx: number, nz: number, at: number) => {
    const l = Math.hypot(nx, nz);
    out.push({
      x,
      z,
      nx: nx / l,
      nz: nz / l,
      top: along(top, at),
      wide: along(wide, at),
      toe: along(toe, at) - DIVE,
    });
  };
  edges.forEach(({ length, nx, nz }, i) => {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const before = edges[i - 1];
    const dot = before ? before.nx * nx + before.nz * nz : 1;
    if (!before) put(ax, az, nx, nz, s);
    else if (dot > ROUND) put(ax, az, nx + before.nx, nz + before.nz, s);
    else
      for (let k = 0; k <= 4; k++) {
        // Round an outward corner in a quarter circle about it.
        const a = (Math.PI / 2) * (k / 4);
        put(
          ax,
          az,
          before.nx * Math.cos(a) + nx * Math.sin(a),
          before.nz * Math.cos(a) + nz * Math.sin(a),
          s
        );
      }
    const parts = Math.max(1, Math.round(length / STRIDE));
    for (let k = 1; k < parts; k++)
      put(
        ax + ((bx - ax) * k) / parts,
        az + ((bz - az) * k) / parts,
        nx,
        nz,
        s + (length * k) / parts
      );
    s += length;
    if (i === edges.length - 1) put(bx, bz, nx, nz, s);
  });
  return out;
}

const WEST = CANAL_X - CANAL_HALF_OUTER;
const EAST = CANAL_X + CANAL_HALF_OUTER;
const BACK = CANAL_SOUTH + 1;
const LOW = CANAL_LEVELS.lowCoping - TUCK;
const HIGH = CANAL_LEVELS.highCoping - TUCK;
/** The overflow's coping lies on its wall, not in it: the turf comes up to its underside. */
const OVER = CANAL_LEVELS.lowCoping - 0.03;
/** Where a bank ends it slopes down into the lawn; it starts from just under it. */
const GONE = LAWN - DIVE / 2;

/** The overflow's stone, whose outer faces the banks round the river end stand against. */
const OUTLET = {
  south: CANAL_NORTH + 8.8,
  north: CANAL_NORTH - 0.8,
  east:
    SITE_LAYOUT.exteriorFeatures.canalBranch.position[0] +
    SITE_LAYOUT.exteriorFeatures.canalBranch.width / 2 +
    0.8,
} as const;

const length = (points: readonly PlanPoint[]) =>
  points
    .slice(1)
    .reduce((sum, [x, z], i) => sum + Math.hypot(x - points[i][0], z - points[i][1]), 0);
/** A crest that rises out of the lawn over `from` metres and goes back into it over `to`. */
const rounded = (whole: number, from: number, to: number, height: number): Course => [
  [0, GONE],
  [from, height],
  [whole - to, height],
  [whole, GONE],
];

function build(): BankStation[][] {
  // From the lock keeper's terrace south past the turning bay, round the closed head and a
  // little way up the towpath, as far as where the flour is set down.
  const eastSide = clipOutline(canalOuterEdge(1), 59, CANAL_SOUTH);
  const southRun: PlanPoint[] = [...eastSide, [EAST, BACK], [WEST, BACK], [WEST, 97.4]];
  const corner = length([...eastSide, [EAST, BACK]]);
  const end = length(southRun);
  // The pond's walk passes the corner within a metre and a half: there the earth is
  // lower against the stone, and steeper.
  const south = stations(
    southRun,
    1,
    [
      [0, GONE],
      [2.6, HIGH],
      [corner - 8.5, HIGH],
      [corner - 4, 0.92],
      [corner, 0.92],
      [corner + 2.6, HIGH],
      [end - 4.5, HIGH],
      [end, GONE],
    ],
    [
      [0, 3.1],
      [corner - 9, 3.1],
      [corner - 4, 1.5],
      [corner, 1.5],
      [corner + 2.4, 2.35],
      [corner + 13, 2.4],
      [end - 5, 2.7],
      [end, 2.7],
    ]
  );
  const straight = (x: number, from: number, to: number, height: number) => {
    const run: PlanPoint[] = [
      [x, from],
      [x, to],
    ];
    return stations(run, x > CANAL_X ? 1 : -1, rounded(to - from, 3, 3, height), [[0, 2.75]]);
  };
  // The river end. The ground falls away to the water, and the crest goes with it.
  const outletSouth: PlanPoint[] = [
    [-131.5, OUTLET.south],
    [OUTLET.east, OUTLET.south],
    [OUTLET.east, -119.5],
  ];
  const turnEast = OUTLET.east + 131.5;
  const outlet = stations(
    outletSouth,
    -1,
    [
      [0, GONE],
      [3.2, OVER],
      [turnEast, OVER],
      [turnEast + 3, OVER],
      [turnEast + 14.3, -3],
    ],
    [
      [0, 3],
      [turnEast, 3.4],
      [turnEast + 5, 4.2],
      [turnEast + 14.3, 3],
    ],
    [
      [0, LAWN],
      [turnEast - 14, -0.12],
      [turnEast, -0.3],
      [turnEast + 4, -0.62],
      [turnEast + 7, -1.25],
      [turnEast + 9, -1.75],
      [turnEast + 14.3, -2.95],
    ]
  );
  // The other side: up the towpath to the head, and a little way round it. Further on
  // the lifebuoy and the rock gardens of the river bank stand against the stone.
  const northRun: PlanPoint[] = [
    [WEST, -91],
    [WEST, OUTLET.north],
    [-143.6, OUTLET.north],
  ];
  const turnWest = -91 - OUTLET.north;
  const northLength = length(northRun);
  const north = stations(
    northRun,
    1,
    [
      [0, GONE],
      [3, LOW],
      [turnWest - 1.5, LOW],
      [turnWest, LOW],
      [turnWest + 2, 0.75],
      [northLength, -0.45],
    ],
    [
      [0, 2.75],
      [turnWest, 2.9],
      [northLength, 3],
    ],
    [
      [0, LAWN],
      [turnWest - 3, LAWN],
      [turnWest, -0.3],
      [northLength, -0.6],
    ]
  );
  return [
    south,
    straight(WEST, 53, 85.6, HIGH),
    straight(WEST, -49.4, 3.4, LOW),
    // From the stone seat by the overflow to the footbridge's path.
    straight(EAST, -98.4, -89.4, LOW),
    north,
    outlet,
  ];
}

/** From the crest (0) to the toe (1), how much of the height is left: a rounded shoulder. */
export const bankFall = (t: number) => 1 - 0.55 * t * t * (3 - 2 * t) - 0.45 * t;
/** Where the rows of the bank lie between crest and toe. */
const ROWS = [0, 0.1, 0.26, 0.45, 0.66, 0.85, 1] as const;

/** One bank as rows of points: `rows` of `columns`, crest first, three numbers a point. */
export interface BankSheet {
  rows: number;
  columns: number;
  points: Float64Array;
  bounds: readonly [minX: number, maxX: number, minZ: number, maxZ: number];
  /** The same four for the strip between each column and the next, and a millimetre more. */
  strips: Float64Array;
}

function sheet(line: readonly BankStation[]): BankSheet {
  const columns = line.length;
  const rows = ROWS.length;
  const points = new Float64Array(rows * columns * 3);
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
  ROWS.forEach((t, r) =>
    line.forEach(({ x, z, nx, nz, top, wide, toe }, i) => {
      // Earth that was tipped and trodden: a hand's breadth of swell, none at the wall.
      const swell = Math.sin(x * 0.83 + z * 0.61) + 0.7 * Math.sin(z * 1.57 - x * 1.21 + 1.1);
      const loose = 4 * t * (1 - t);
      const out = wide * t * (1 + 0.05 * swell * t);
      const y = toe + (top - toe) * bankFall(t) + 0.035 * swell * loose * Math.min(1, top - toe);
      const px = x + nx * out;
      const pz = z + nz * out;
      points.set([px, y, pz], (r * columns + i) * 3);
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minZ = Math.min(minZ, pz);
      maxZ = Math.max(maxZ, pz);
    })
  );
  const strips = new Float64Array((columns - 1) * 4);
  for (let i = 0; i < columns - 1; i++) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let r = 0; r < rows; r++)
      for (let k = i; k < i + 2; k++) {
        const at = (r * columns + k) * 3;
        x0 = Math.min(x0, points[at]);
        x1 = Math.max(x1, points[at]);
        z0 = Math.min(z0, points[at + 2]);
        z1 = Math.max(z1, points[at + 2]);
      }
    strips.set([x0 - 1e-3, x1 + 1e-3, z0 - 1e-3, z1 + 1e-3], i * 4);
  }
  return { rows, columns, points, bounds: [minX, maxX, minZ, maxZ], strips };
}

let stood: { line: readonly BankStation[]; sheet: BankSheet }[] | undefined;
/** Every bank, built when it is first asked for; none with finWater off. */
export function canalBanks() {
  return (stood ??= CANAL_BANKS_ON ? build().map((line) => ({ line, sheet: sheet(line) })) : []);
}

/** Height of the banks' turf at a place, or null where there is none. */
export function canalBankHeight(x: number, z: number): number | null {
  if (!CANAL_BANKS_ON || x < WEST - 6 || x > OUTLET.east + 6 || z < -125 || z > BACK + 4)
    return null;
  let best: number | null = null;
  for (const { sheet: s } of canalBanks()) {
    const [minX, maxX, minZ, maxZ] = s.bounds;
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    const { points: p, columns, rows, strips } = s;
    for (let i = 0; i < columns - 1; i++) {
      const k = i * 4;
      if (x < strips[k] || x > strips[k + 1] || z < strips[k + 2] || z > strips[k + 3]) continue;
      for (let r = 0; r < rows - 1; r++) {
        const a = (r * columns + i) * 3;
        const b = a + 3;
        const c = a + columns * 3;
        const d = c + 3;
        const y = within(p, a, c, b, x, z) ?? within(p, b, c, d, x, z);
        if (y !== null && (best === null || y > best)) best = y;
      }
    }
  }
  return best;
}

/** Where a clump stands on a bank: the lowest turf under its spread, so no side hangs in the air. */
export function canalBankFooting(x: number, z: number): number | null {
  let low = canalBankHeight(x, z);
  if (low === null) return null;
  for (let k = 0; k < 4; k++) {
    const side = k & 1 ? 0.28 : -0.28;
    const y = canalBankHeight(k < 2 ? x + side : x, k < 2 ? z : z + side);
    if (y !== null && y < low) low = y;
  }
  return low;
}

/** Height of one triangle over a place, or null beside it. */
function within(p: Float64Array, a: number, b: number, c: number, x: number, z: number) {
  const ax = p[a],
    az = p[a + 2];
  const bx = p[b] - ax,
    bz = p[b + 2] - az;
  const cx = p[c] - ax,
    cz = p[c + 2] - az;
  const area = bx * cz - cx * bz;
  if (Math.abs(area) < 1e-9) return null;
  const v = ((x - ax) * cz - cx * (z - az)) / area;
  const w = (bx * (z - az) - (x - ax) * bz) / area;
  if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) return null;
  return p[a + 1] + v * (p[b + 1] - p[a + 1]) + w * (p[c + 1] - p[a + 1]);
}
