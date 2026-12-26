/**
 * The canal's stone and water with a working lock in it (ART E8): the banks and
 * the lock's two islands, the wet line on them, and the three waters. All of it
 * is cut from the one outline in `constants/canalLockLayout.ts`, in world metres.
 */
import * as THREE from 'three';
import {
  CANAL_EAST_NORTH,
  CANAL_GATES,
  CANAL_HALF_OUTER,
  CANAL_HALF_WATER,
  CANAL_LEVELS,
  CANAL_LOCK,
  CANAL_NORTH,
  CANAL_SOUTH,
  CANAL_X,
  canalEdgeX,
  canalOuterEdge,
  canalWaterEdge,
  clipOutline,
  type PlanPoint,
} from '../../constants/canalLockLayout';
import { COPING_BED, layBed, layCoping } from './canalCoping';
import { CANAL_WALL_STAIN } from './canalOutletGeometry';
import { artOn } from '../../runtime/artSwitches';

/** The bank maps' own scale: 220 m of stone to one u, 1.5 m of courses to one v. */
const WALL_U = 220;
const WALL_V = 1.5;
const WALL_MIDDLE = 0.3;
/** Two faces that meet flatter than this are one rounded face. */
const ROUND = Math.cos(THREE.MathUtils.degToRad(35));

interface Mesh {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}
const mesh = (): Mesh => ({ positions: [], normals: [], uvs: [], indices: [] });
function finish(data: Mesh, name: string) {
  const geometry = new THREE.BufferGeometry();
  geometry.name = name;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geometry.setIndex(data.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** For each edge of an open outline, its unit normal to the left of its travel times `turn`. */
function edgeNormals(points: readonly PlanPoint[], turn: number) {
  return points.slice(1).map(([bx, bz], i) => {
    const [ax, az] = points[i];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return [(turn * (bz - az)) / length, (-turn * (bx - ax)) / length] as const;
  });
}

/** An upright face along an outline, rounded where the outline is. */
function face(into: Mesh, points: readonly PlanPoint[], turn: number, bottom: number, top: number) {
  const normals = edgeNormals(points, turn);
  let along = points[0][1];
  for (let i = 0; i < normals.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1e-6) continue;
    const blend = (j: number) => {
      const n = normals[i];
      const m = normals[j];
      if (!m || n[0] * m[0] + n[1] * m[1] < ROUND) return n;
      const x = n[0] + m[0];
      const z = n[1] + m[1];
      const l = Math.hypot(x, z);
      return [x / l, z / l] as const;
    };
    const na = blend(i - 1);
    const nb = blend(i + 1);
    const base = into.positions.length / 3;
    for (const [x, z, n, s] of [
      [ax, az, na, along],
      [bx, bz, nb, along + length],
    ] as const)
      for (const y of [bottom, top]) {
        into.positions.push(x, y, z);
        into.normals.push(n[0], 0, n[1]);
        into.uvs.push(s / WALL_U, (y - WALL_MIDDLE) / WALL_V);
      }
    // a-low, a-high, b-low, b-high; wound to look along the normal.
    if (turn > 0) into.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    else into.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    along += length;
  }
}

/** A level top over a closed plan. */
function top(into: Mesh, contour: readonly PlanPoint[], y: number) {
  const shape = contour.map(([x, z]) => new THREE.Vector2(x, z));
  const base = into.positions.length / 3;
  for (const [x, z] of contour) {
    into.positions.push(x, y, z);
    into.normals.push(0, 1, 0);
    into.uvs.push((x - CANAL_X) / WALL_U, z / WALL_V);
  }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(shape, [])) {
    const [ax, az] = contour[a];
    const [bx, bz] = contour[b];
    const [cx, cz] = contour[c];
    // Seen from above, x right and z down, this way round looks up.
    const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0;
    into.indices.push(base + a, base + (up ? b : c), base + (up ? c : b));
  }
}

/** The wall maps' repeat along u: `WALL_U` metres of two-metre tiles. */
const WALL_REPEAT = WALL_U / 2;

/**
 * finWater: the banks outside the lock, with one row of long stones along the water in
 * place of the wall's courses laid flat. The lock's own islands keep their dressed edge.
 */
function laidBanks(stone: Mesh) {
  const { foot, lowCoping, highCoping } = CANAL_LEVELS;
  const { northNose, southNose, raiseZ } = CANAL_LOCK;
  for (const side of [-1, 1] as const) {
    const start = side < 0 ? CANAL_NORTH : CANAL_EAST_NORTH;
    for (const [from, to, height, laid] of [
      [start, northNose, lowCoping, true],
      [northNose, raiseZ, lowCoping, false],
      [raiseZ, southNose, highCoping, false],
      [southNose, CANAL_SOUTH, highCoping, true],
    ] as const) {
      const inner = tidy(clipOutline(canalWaterEdge(side), from, to));
      const outer = tidy(clipOutline(canalOuterEdge(side), from, to));
      const under = laid ? height - COPING_BED : height;
      face(stone, inner, -side, foot, under);
      face(stone, outer, side, foot, under);
      if (!laid) {
        top(stone, [...inner, ...[...outer].reverse()], height);
        continue;
      }
      layBed(stone, inner, outer, height, WALL_REPEAT);
      // The head's own row runs from side to side, and these stop at it.
      const row = to === CANAL_SOUTH ? tidy(clipOutline(inner, from, to - 0.05)) : inner;
      layCoping(stone, row, side, height, WALL_REPEAT);
    }
  }
  const row = (z: number): PlanPoint[] => [
    [CANAL_X + CANAL_HALF_OUTER + 0.02, z],
    [CANAL_X - CANAL_HALF_OUTER - 0.02, z],
  ];
  layBed(stone, row(CANAL_SOUTH), row(CANAL_SOUTH + 1), highCoping, WALL_REPEAT);
  layCoping(stone, row(CANAL_SOUTH), 1, highCoping, WALL_REPEAT, { ends: true });
}

const tidy = (points: readonly PlanPoint[]) =>
  points.filter(
    ([x, z], i) => i === 0 || Math.hypot(x - points[i - 1][0], z - points[i - 1][1]) > 1e-5
  );

/**
 * Both banks, the lock's islands and the closed south head: one mesh in the
 * canal's own wall material. The coping stands at 1.05 below the lock and at
 * 1.35 from its islands south.
 */
export function createLockedCanalWalls(): THREE.BufferGeometry {
  const stone = mesh();
  const { foot, lowCoping, highCoping } = CANAL_LEVELS;
  const raise = CANAL_LOCK.raiseZ;
  const laid = artOn('finWater');
  if (laid) laidBanks(stone);
  for (const side of [-1, 1] as const) {
    const start = side < 0 ? CANAL_NORTH : CANAL_EAST_NORTH;
    // ART finWater: the two whole banks go when finWater is on for good.
    for (const [from, to, height] of laid
      ? []
      : ([
          [start, raise, lowCoping],
          [raise, CANAL_SOUTH, highCoping],
        ] as const)) {
      const inner = tidy(clipOutline(canalWaterEdge(side), from, to));
      const outer = tidy(clipOutline(canalOuterEdge(side), from, to));
      face(stone, inner, -side, foot, height);
      face(stone, outer, side, foot, height);
      top(stone, [...inner, ...[...outer].reverse()], height);
    }
    // The step up onto the lockside.
    const inner = canalEdgeX(side, raise);
    const outer = CANAL_X + side * CANAL_HALF_OUTER;
    const step: PlanPoint[] = [
      [Math.min(inner, outer), raise],
      [Math.max(inner, outer), raise],
    ];
    face(stone, step, 1, lowCoping, highCoping);
  }
  // The closed head opposite the weir, as wide as both banks.
  const west = CANAL_X - CANAL_HALF_OUTER;
  const east = CANAL_X + CANAL_HALF_OUTER;
  const back = CANAL_SOUTH + 1;
  face(
    stone,
    [
      [CANAL_X - CANAL_HALF_WATER, CANAL_SOUTH],
      [CANAL_X + CANAL_HALF_WATER, CANAL_SOUTH],
    ],
    1,
    foot,
    laid ? highCoping - COPING_BED : highCoping
  );
  face(
    stone,
    [
      [west, back],
      [east, back],
    ],
    -1,
    foot,
    laid ? highCoping - COPING_BED : highCoping
  );
  for (const [x, turn] of [
    [west, -1],
    [east, 1],
  ] as const)
    face(
      stone,
      [
        [x, CANAL_SOUTH],
        [x, back],
      ],
      turn,
      foot,
      laid ? highCoping - COPING_BED : highCoping
    );
  // ART finWater: the head's one flat top goes when finWater is on for good.
  if (!laid)
    top(
      stone,
      [
        [west, CANAL_SOUTH],
        [east, CANAL_SOUTH],
        [east, back],
        [west, back],
      ],
      highCoping
    );
  return finish(stone, 'canal-lock-walls');
}

/** The weed at the waterline (finWater). */
const WEED = new THREE.Color('#46552a');

/** z of the line a shut pair of leaves draws across the water. */
export function gateLineZ(heel: number, x: number): number {
  const across = Math.min(Math.abs(x - CANAL_X), CANAL_GATES.heelX);
  return heel + CANAL_GATES.point * (1 - across / CANAL_GATES.heelX);
}

/**
 * The wet, dark line at the water, all along the stone (`watCanalStain`). In
 * the chamber it is a whole wet face up to the higher water, for the stone
 * there is under water twice in every voyage.
 */
export function createLockedCanalStain(tint: THREE.Color): THREE.BufferGeometry {
  const { below, height, alpha, standoff, step } = CANAL_WALL_STAIN;
  const { low, high } = CANAL_LEVELS;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const wander = (s: number, x: number) =>
    0.5 + 0.3 * Math.sin(s * 0.71 + x) + 0.2 * Math.sin(s * 2.3 - x * 0.5);
  /** Rows of (height, strength) at one place, bottom to top. */
  type Rows = (
    s: number,
    x: number
  ) => readonly (readonly [height: number, strength: number, colour?: THREE.Color])[];
  const strip = (points: readonly PlanPoint[], turn: number, rows: Rows) => {
    const n = edgeNormals(points, turn);
    let s = points[0][1];
    for (let i = 0; i < n.length; i++) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const length = Math.hypot(bx - ax, bz - az);
      const parts = Math.max(1, Math.ceil(length / step));
      const base = positions.length / 3;
      let count = 0;
      for (let j = 0; j <= parts; j++) {
        const t = j / parts;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const column = rows(s + length * t, x);
        count = column.length;
        for (const [y, strength, colour = tint] of column) {
          positions.push(x + n[i][0] * standoff, y, z + n[i][1] * standoff);
          normals.push(n[i][0], 0, n[i][1]);
          colors.push(colour.r, colour.g, colour.b, strength);
        }
      }
      for (let j = 0; j < parts; j++)
        for (let k = 0; k < count - 1; k++) {
          const a = base + j * count + k;
          const b = a + count;
          if (turn > 0) indices.push(a, a + 1, b, b, a + 1, b + 1);
          else indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      s += length;
    }
  };
  // The higher water stands closer under its coping, so its line is narrower.
  const line = (level: number, coping: number): Rows => {
    const room = Math.min(1, (coping - level) / 0.56);
    // finWater: a hand's breadth of green over the wet, where the weed stops growing.
    if (artOn('finWater'))
      return (s, x) => [
        [level - below, 0.82],
        [level + room * (0.09 + 0.05 * wander(s * 1.9, x)), 0.74, WEED],
        [level + room * (0.2 + 0.1 * wander(s, x)), 0.34, WEED],
        [level + room * (height[0] + (height[1] - height[0]) * wander(s, x)), 0],
      ];
    return (s, x) => [
      [level - below, alpha[0]],
      [level + room * (height[0] + (height[1] - height[0]) * wander(s, x)), alpha[1]],
    ];
  };
  const lowLine = line(low, CANAL_LEVELS.lowCoping);
  const highLine = line(high, CANAL_LEVELS.highCoping);
  const chamber: Rows = (s, x) => {
    const edge = wander(s, x);
    return [
      [low - below, 0.86],
      [low + 0.3 + 0.12 * edge, 0.66],
      [high - 0.16 + 0.05 * edge, 0.5],
      [high + 0.02 + 0.1 * edge, 0],
    ];
  };
  const [lower, upper] = CANAL_GATES.heels;
  for (const side of [-1, 1] as const) {
    const edge = canalWaterEdge(side);
    const start = side < 0 ? CANAL_NORTH : CANAL_EAST_NORTH;
    strip(tidy(clipOutline(edge, start, lower)), -side, lowLine);
    strip(tidy(clipOutline(edge, lower, upper)), -side, chamber);
    strip(tidy(clipOutline(edge, upper, CANAL_SOUTH)), -side, highLine);
  }
  const west = CANAL_X - CANAL_HALF_WATER;
  const east = CANAL_X + CANAL_HALF_WATER;
  const head = (z: number, turn: number, rows: Rows) =>
    strip(
      [
        [west, z],
        [east, z],
      ],
      turn,
      rows
    );
  head(CANAL_NORTH, -1, lowLine);
  head(CANAL_SOUTH, 1, highLine);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-lock-wall-stain';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** The z the canal's own water plane was centred on; its mesh stands there, turned flat. */
export const CANAL_WATER_CENTRE = (CANAL_NORTH + CANAL_SOUTH) / 2;

/**
 * The three waters in one mesh: the pound below, the chamber and the pound
 * above. It stands in the old plane's frame (laid flat by a -90 degree turn
 * about x, its local z the height), and its uv is the old plane's too, across
 * the channel, so the shading runs on from one water to the next. Only in a bay
 * is u stretched, to stay the way to the nearest stone.
 *
 * `setLevel` moves the chamber, a few dozen corners. The seams lie along the
 * middle of the shut leaves, and where the leaves are open both sides are level.
 */
export function createLockedCanalWater() {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const width = CANAL_HALF_WATER * 2;
  const bank = CANAL_X - CANAL_HALF_WATER;
  const length = CANAL_SOUTH - CANAL_NORTH;
  const place = (x: number, z: number, y: number, u: number) => {
    positions.push(x - CANAL_X, CANAL_WATER_CENTRE - z, y);
    normals.push(0, 0, 1);
    uvs.push(u, (CANAL_SOUTH - z) / length);
  };
  const across = (x: number) => THREE.MathUtils.clamp((x - bank) / width, 0, 1);
  /** One water, from z to z; `from` or `to` may be a gate's heel instead. */
  const body = (
    from: number,
    to: number,
    fromGate: number | null,
    toGate: number | null,
    y: number
  ) => {
    const first = positions.length / 3;
    const rows: (() => void)[] = [];
    const heelWidth = CANAL_LOCK.chamberHalf + CANAL_LOCK.recess;
    const gateRow = (heel: number) => () => {
      for (const x of [CANAL_X - heelWidth, CANAL_X, CANAL_X + heelWidth])
        place(x, gateLineZ(heel, x), y, across(x));
    };
    const stops = new Set<number>([from, to]);
    for (const side of [-1, 1] as const)
      for (const [, z] of canalWaterEdge(side)) if (z > from && z < to) stops.add(z);
    const zs = [...stops].sort((a, b) => a - b);
    // Rows a hair apart are one corner of the stone seen from both sides.
    const at = (z: number) => {
      const w = canalEdgeX(-1, z);
      const e = canalEdgeX(1, z);
      place(w, z, y, across(w));
      place(CANAL_X, z, y, 0.5);
      place(e, z, y, across(e));
    };
    if (fromGate !== null) rows.push(gateRow(fromGate));
    let last = -Infinity;
    for (const z of zs) {
      if (fromGate !== null && z <= fromGate + CANAL_GATES.point + 0.02) continue;
      if (toGate !== null && z >= toGate - 0.02) continue;
      if (z - last < 1e-4) continue;
      last = z;
      rows.push(() => at(z));
    }
    if (toGate !== null) rows.push(gateRow(toGate));
    rows.forEach((row, i) => {
      row();
      if (!i) return;
      const a = first + (i - 1) * 3;
      for (const k of [0, 1])
        indices.push(a + k, a + k + 3, a + k + 1, a + k + 1, a + k + 3, a + k + 4);
    });
    return [first, positions.length / 3] as const;
  };
  const [lower, upper] = CANAL_GATES.heels;
  body(CANAL_NORTH, lower, null, lower, CANAL_LEVELS.low);
  const chamber = body(lower, upper, lower, upper, CANAL_LEVELS.low);
  body(upper, CANAL_SOUTH, upper, null, CANAL_LEVELS.high);
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-lock-water';
  const position = new THREE.Float32BufferAttribute(positions, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  let level: number = CANAL_LEVELS.low;
  return {
    geometry,
    /** The chamber's vertices, first and one past the last. */
    chamber,
    setLevel(next: number) {
      if (next === level) return;
      level = next;
      for (let i = chamber[0]; i < chamber[1]; i++) position.setZ(i, next);
      position.needsUpdate = true;
    },
  };
}
