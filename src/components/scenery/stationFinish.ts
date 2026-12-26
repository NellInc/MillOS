import * as THREE from 'three';
import {
  FRAME_BOTTOM,
  HALL_BAY,
  HALL_RUNS,
  HALL_SHELL,
  runPanes,
  WING_SASH,
  WING_SASHES,
  type HallOpening,
  type HallRun,
} from '../../constants/stationHallLayout';
import { FLAG_FACE } from '../../textures/stationSurfaces';
import type { RailwayGeometry, V3 } from './railwayGeometry';

/**
 * RIVERSIDE STATION, FINISHED (finStation): what a joiner, a mason and an iron
 * founder would have done to the building. Sashes let into their openings, boards
 * on the canopy and under the eaves, a valance of separate boards, whole castings,
 * studs that meet a rafter, coping stones that can be counted.
 *
 * Every part goes into a batch the station draws already, and is laid as single
 * faces: what nobody can see is not built.
 */

/** Loose faces of one batch, each with its own colour. */
export class Faces {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private t: number[] = [];

  /** A flat convex face, turned so that it looks toward `out`. */
  face(points: readonly V3[], colour: THREE.Color, out: V3, normal?: V3, uv?: readonly number[]) {
    const [a, b, d] = points;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ad = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [
      ab[1] * ad[2] - ab[2] * ad[1],
      ab[2] * ad[0] - ab[0] * ad[2],
      ab[0] * ad[1] - ab[1] * ad[0],
    ];
    const long = Math.hypot(n[0], n[1], n[2]) || 1;
    const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
    n = n.map((v) => (flip ? -v : v) / long);
    const shown = normal ?? n;
    const put = (i: number) => {
      this.p.push(...points[i]);
      this.n.push(shown[0], shown[1], shown[2]);
      this.c.push(colour.r, colour.g, colour.b);
      if (uv) this.t.push(uv[2 * i], uv[2 * i + 1]);
      else this.t.push(0, 0);
    };
    for (let i = 1; i < points.length - 1; i++) {
      put(0);
      put(flip ? i + 1 : i);
      put(flip ? i : i + 1);
    }
  }

  /** The named sides ('+x', '-y' and so on) of an upright box. */
  box(min: V3, max: V3, colour: THREE.Color, sides: string) {
    for (const side of sides.split(' ')) {
      const axis = 'xyz'.indexOf(side[1]);
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const at = side[0] === '+' ? max[axis] : min[axis];
      const corner = (a: number, b: number): V3 => {
        const q = [0, 0, 0];
        q[axis] = at;
        q[u] = a;
        q[v] = b;
        return q as unknown as V3;
      };
      const out = [0, 0, 0];
      out[axis] = side[0] === '+' ? 1 : -1;
      this.face(
        [
          corner(min[u], min[v]),
          corner(max[u], min[v]),
          corner(max[u], max[v]),
          corner(min[u], max[v]),
        ],
        colour,
        out as unknown as V3
      );
    }
  }

  /** Into a batch. `project` lays the batch's picture over them in metres. */
  into(batch: RailwayGeometry, project = true) {
    if (!this.p.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    batch.keep(geometry, project);
  }
}

/** Seeded, 0 to 1. */
const chance = (a: number, b = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const tone = (hex: string, by = 1) => new THREE.Color(hex).multiplyScalar(by);

interface Batches {
  readonly brick: RailwayGeometry;
  readonly render: RailwayGeometry;
  readonly paving: RailwayGeometry;
  readonly paint: RailwayGeometry;
  readonly panes?: RailwayGeometry;
}
interface Colours {
  readonly green: string;
  readonly cream: string;
  readonly soffit: string;
  readonly iron: string;
  readonly timber: string;
  readonly coping: string;
  readonly tactile: string;
  readonly safetyLine: string;
  readonly gableRender: string;
  readonly render: string;
  readonly canopyRoof: string;
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

type Place = (along: number, y: number, proud: number) => V3;
const plane =
  (axis: 'x' | 'z', face: number, out: 1 | -1): Place =>
  (along, y, proud) =>
    axis === 'x' ? [face + out * proud, y, along] : [along, y, face + out * proud];

export const SASH = {
  /** The frame laps the wall by this much, and covers this much of the hole. */
  lap: 0.06,
  cover: 0.016,
  bar: 0.026,
  proud: 0.036,
  /** The glass stands behind the wall's face. */
  glass: -0.014,
  /** As deep as the wall's outer skin: the frame lines the hole. */
  back: -0.15,
} as const;

interface SashShape {
  readonly lap: readonly [side: number, foot: number, head: number];
  readonly cover: number;
  readonly proud: number;
  readonly glass: number;
  readonly back: number;
  readonly rows: number;
  readonly across: number;
  readonly bar: number;
}

/** One timber light: its frame lines the hole, the bars run into it, each pane sits its own way. */
export function sashLight(
  paint: Faces,
  panes: Faces,
  at: Place,
  hole: HallOpening,
  shape: SashShape,
  colour: THREE.Color,
  seed: number
) {
  const o = at(0, 0, 0);
  const f = at(0, 0, 1);
  const out: V3 = [f[0] - o[0], 0, f[2] - o[2]];
  const e = at(1, 0, 0);
  const side: V3 = [e[0] - o[0], 0, e[2] - o[2]];
  const minus: V3 = [-side[0], 0, -side[2]];
  const { proud, glass, back, cover, bar } = shape;
  const [lap, foot, head] = shape.lap;
  const outer = [hole.a0 - lap, hole.a1 + lap, hole.y0 - foot, hole.y1 + head];
  const inner = [hole.a0 + cover, hole.a1 - cover, hole.y0 + cover, hole.y1 - cover];
  const bead = 0.012;
  const mid = [inner[0] - bead, inner[1] + bead, inner[2] - bead, inner[3] + bead];
  const corner = (r: readonly number[], i: number, p: number) =>
    at(r[i === 0 || i === 3 ? 0 : 1], r[i < 2 ? 2 : 3], p);
  const inward: V3[] = [[0, 1, 0], minus, [0, -1, 0], side];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    paint.face(
      [
        corner(outer, i, proud),
        corner(outer, j, proud),
        corner(mid, j, proud),
        corner(mid, i, proud),
      ],
      colour,
      out
    );
    // The bead slopes to the glass; behind it the frame lines the wall.
    paint.face(
      [
        corner(mid, i, proud),
        corner(mid, j, proud),
        corner(inner, j, proud - bead),
        corner(inner, i, proud - bead),
      ],
      colour,
      out
    );
    paint.face(
      [
        corner(inner, i, proud - bead),
        corner(inner, j, proud - bead),
        corner(inner, j, back),
        corner(inner, i, back),
      ],
      colour,
      inward[i]
    );
  }
  const [a0, a1, y0, y1] = inner;
  const { rows, across } = shape;
  const face = glass + 0.034;
  const half = bar / 2;
  const nose = bar * 0.2;
  const strip = (from: V3[], to: V3[], ways: readonly V3[]) => {
    for (let k = 0; k < 4; k++)
      paint.face([from[k], to[k], to[(k + 1) % 4], from[(k + 1) % 4]], colour, ways[k]);
  };
  const behind: V3 = [-out[0], 0, -out[2]];
  for (let c = 1; c < across; c++) {
    const m = a0 + ((a1 - a0) * c) / across;
    const ring = (y: number) => [
      at(m - half, y, glass - 0.004),
      at(m - nose, y, face),
      at(m + nose, y, face),
      at(m + half, y, glass - 0.004),
    ];
    strip(ring(y0), ring(y1), [minus, out, side, behind]);
  }
  for (let r = 1; r < rows; r++) {
    const m = y0 + ((y1 - y0) * r) / rows;
    const ring = (a: number) => [
      at(a, m - half, glass - 0.004),
      at(a, m - nose, face - 0.002),
      at(a, m + nose, face - 0.002),
      at(a, m + half, glass - 0.004),
    ];
    strip(ring(a0), ring(a1), [[0, -1, 0], out, [0, 1, 0], behind]);
  }
  const white = new THREE.Color('#ffffff');
  for (let c = 0; c < across; c++)
    for (let r = 0; r < rows; r++) {
      const [p0, p1] = [a0 + ((a1 - a0) * c) / across, a0 + ((a1 - a0) * (c + 1)) / across];
      const [q0, q1] = [y0 + ((y1 - y0) * r) / rows, y0 + ((y1 - y0) * (r + 1)) / rows];
      // Set in putty by hand: up to a degree and a half out of true.
      const lean = (chance(seed * 7 + c * 3 + r, 1) - 0.5) * 0.05;
      const tip = (chance(seed * 5 + c * 11 + r * 3, 2) - 0.5) * 0.04;
      const n = new THREE.Vector3(
        out[0] + side[0] * lean,
        tip,
        out[2] + side[2] * lean
      ).normalize();
      panes.face(
        [at(p0, q0, glass), at(p1, q0, glass), at(p1, q1, glass), at(p0, q1, glass)],
        white,
        out,
        [n.x, n.y, n.z]
      );
    }
}

const RUN_FACE = {
  street: ['x', HALL_SHELL.minX, -1],
  bay: ['x', HALL_BAY.front, -1],
  platform: ['x', HALL_SHELL.maxX, 1],
  south: ['z', HALL_SHELL.southZ, 1],
} as const;

/** One timber-framed run: posts, rails, a sloping sill and a sash in every light. */
function framedRun(paint: Faces, panes: Faces, run: HallRun, colour: THREE.Color, seed: number) {
  const [axis, wall, out] = RUN_FACE[run.side];
  const at = plane(axis, wall, out);
  const { from, to, top } = run;
  const bottom = FRAME_BOTTOM;
  const [o, f, e] = [at(0, 0, 0), at(0, 0, 1), at(1, 0, 0)];
  const front: V3 = [f[0] - o[0], 0, f[2] - o[2]];
  const side: V3 = [e[0] - o[0], 0, e[2] - o[2]];
  const minus: V3 = [-side[0], 0, -side[2]];
  /** A member of the frame: its face and the sides that show. */
  const member = (a0: number, a1: number, y0: number, y1: number, proud: number, ends: boolean) => {
    paint.face(
      [at(a0, y0, proud), at(a1, y0, proud), at(a1, y1, proud), at(a0, y1, proud)],
      colour,
      front
    );
    if (ends)
      for (const [a, way] of [
        [a0, minus],
        [a1, side],
      ] as const)
        paint.face(
          [at(a, y0, -0.03), at(a, y0, proud), at(a, y1, proud), at(a, y1, -0.03)],
          colour,
          way
        );
    else
      for (const [y, way] of [
        [y0, [0, -1, 0]],
        [y1, [0, 1, 0]],
      ] as const)
        paint.face(
          [at(a0, y, -0.03), at(a0, y, proud), at(a1, y, proud), at(a1, y, -0.03)],
          colour,
          way
        );
  };
  for (const [y0, y1] of [
    [bottom, bottom + 0.24],
    [top - 0.82, top - 0.7],
    [top - 0.16, top],
  ])
    member(from, to, y0, y1, 0.06, false);
  // The sill: it slopes, throws the rain clear and has a drip.
  const sill = [
    [0.034, bottom + 0.282],
    [0.118, bottom + 0.25],
    [0.118, bottom + 0.215],
    [0.06, bottom + 0.215],
  ] as const;
  const ways: readonly V3[] = [[front[0] * 0.3, 1, front[2] * 0.3], front, [0, -1, 0]];
  for (let k = 0; k < 3; k++)
    paint.face(
      [
        at(from, sill[k][1], sill[k][0]),
        at(to, sill[k][1], sill[k][0]),
        at(to, sill[k + 1][1], sill[k + 1][0]),
        at(from, sill[k + 1][1], sill[k + 1][0]),
      ],
      colour,
      ways[k]
    );
  for (const [a, way] of [
    [from, minus],
    [to, side],
  ] as const)
    paint.face(
      sill.map(([p, y]) => at(a, y, p)),
      colour,
      way
    );
  const count = Math.max(1, Math.round((to - from) / 0.95));
  for (let i = 0; i <= count; i++) {
    const a = from + (i * (to - from)) / count;
    member(a - 0.07, a + 0.07, bottom + 0.24, top - 0.16, 0.05, true);
  }
  runPanes(run).forEach((hole, i) => {
    const main = i % 2 === 0;
    sashLight(
      paint,
      panes,
      at,
      hole,
      {
        lap: [0.045, 0.062, 0.062],
        cover: SASH.cover,
        proud: SASH.proud,
        glass: SASH.glass,
        back: SASH.back,
        rows: main ? 3 : 1,
        across: 2,
        bar: SASH.bar,
      },
      colour,
      seed * 40 + i
    );
  });
}

/** Every run of `side`; returns the lights' spans along the wall, for the window boxes. */
export function finishedRuns(
  b: Batches,
  side: HallRun['side'],
  colours: Colours
): [number, number][] {
  const paint = new Faces();
  const panes = new Faces();
  const green = tone(colours.green);
  const lights: [number, number][] = [];
  HALL_RUNS.forEach((run, i) => {
    if (run.side !== side) return;
    framedRun(paint, panes, run, green, i + 1);
    runPanes(run).forEach((pane, k) => k % 2 === 0 && lights.push([pane.a0, pane.a1]));
  });
  paint.into(b.paint);
  if (b.panes) panes.into(b.panes);
  return lights;
}

const WING_FACE = {
  street: ['x', HALL_SHELL.minX - 0.1, -1],
  platform: ['x', HALL_SHELL.maxX + 0.1, 1],
  north: ['z', 32, -1],
} as const;

/** The brick wing's sliding sashes, set back in their brick. */
export function finishedWingSashes(b: Batches, colours: Colours) {
  const paint = new Faces();
  const panes = new Faces();
  const cream = tone(colours.cream, 0.96);
  WING_SASHES.forEach(({ side, at: middle }, i) => {
    const [axis, wall, out] = WING_FACE[side];
    const at = plane(axis, wall, out);
    const { half, bottom, top } = WING_SASH;
    const meeting = (bottom + top) / 2;
    const sash = (y0: number, y1: number, proud: number, seed: number) =>
      sashLight(
        paint,
        panes,
        at,
        { a0: middle - half, a1: middle + half, y0, y1 },
        {
          lap: [0, 0, 0],
          cover: 0.052,
          proud,
          glass: proud - 0.04,
          back: proud - 0.05,
          rows: 1,
          across: 2,
          bar: 0.024,
        },
        cream,
        seed
      );
    sash(meeting - 0.03, top, -0.05, 70 + i);
    sash(bottom, meeting + 0.03, -0.09, 80 + i);
  });
  paint.into(b.paint);
  if (b.panes) panes.into(b.panes);
}

// ---------------------------------------------------------------------------
// Dirt where dirt gathers
// ---------------------------------------------------------------------------

/** A wall that weathers: the plane it stands in, the heights to cut it at, and how dark it is. */
export interface WeatheredWall {
  readonly axis: 'x' | 'z';
  readonly at: number;
  readonly cuts: readonly number[];
  /** Cuts across the wall, where its colour changes from one panel to the next. */
  readonly upright?: readonly number[];
  /** More cuts across, for the pieces between two heights alone (endStation's wet runs). */
  readonly band?: {
    readonly from: number;
    readonly to: number;
    readonly upright: readonly number[];
  };
  /** Pieces narrower than this are left alone (they are behind a frame). */
  readonly wider?: number;
  readonly tone: (y: number, along: number, middle: number, middleY: number) => number;
}

/** Cuts the faces that lie in `walls` and shades them; the rest pass through. */
export function weathered(
  geometry: THREE.BufferGeometry,
  walls: readonly WeatheredWall[]
): THREE.BufferGeometry {
  const { position, normal, uv, color } = geometry.attributes as Record<
    string,
    THREE.BufferAttribute
  >;
  type Corner = number[];
  const out: Corner[] = [];
  const read = (i: number): Corner => [
    position.getX(i),
    position.getY(i),
    position.getZ(i),
    normal.getX(i),
    normal.getY(i),
    normal.getZ(i),
    uv.getX(i),
    uv.getY(i),
    color.getX(i),
    color.getY(i),
    color.getZ(i),
  ];
  const split = (poly: Corner[], k: number, at: number): Corner[][] => {
    const low: Corner[] = [];
    const high: Corner[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      if (a[k] <= at + 1e-6) low.push(a);
      if (a[k] >= at - 1e-6) high.push(a);
      if (
        (a[k] - at) * (b[k] - at) < 0 &&
        Math.min(Math.abs(a[k] - at), Math.abs(b[k] - at)) > 1e-6
      ) {
        const t = (at - a[k]) / (b[k] - a[k]);
        const c = a.map((v, j) => v + (b[j] - v) * t);
        low.push(c);
        high.push(c);
      }
    });
    return [low, high].filter((p) => p.length > 2);
  };
  for (let i = 0; i < position.count; i += 3) {
    const tri = [read(i), read(i + 1), read(i + 2)];
    const wall = walls.find((w) => {
      const k = w.axis === 'x' ? 0 : 2;
      return Math.abs(tri[0][3 + k]) > 0.99 && tri.every((c) => Math.abs(c[k] - w.at) < 0.002);
    });
    const k = wall?.axis === 'x' ? 2 : 0;
    const wide = Math.max(...tri.map((c) => c[k])) - Math.min(...tri.map((c) => c[k]));
    if (!wall || wide < (wall.wider ?? 0)) {
      out.push(...tri);
      continue;
    }
    let pieces: Corner[][] = [tri];
    for (const at of wall.upright ?? []) pieces = pieces.flatMap((p) => split(p, k, at));
    for (const y of wall.cuts) pieces = pieces.flatMap((p) => split(p, 1, y));
    const band = wall.band;
    if (band)
      pieces = pieces.flatMap((piece) => {
        const y = piece.reduce((sum, c) => sum + c[1], 0) / piece.length;
        if (y < band.from || y > band.to) return [piece];
        return band.upright.reduce((cut, at) => cut.flatMap((p) => split(p, k, at)), [piece]);
      });
    for (const piece of pieces) {
      const mean = (j: number) => piece.reduce((sum, c) => sum + c[j], 0) / piece.length;
      const [middle, middleY] = [mean(k), mean(1)];
      const shaded = piece.map((c) => {
        const by = wall.tone(c[1], c[k], middle, middleY);
        // Dirt is brown: it takes the blue first.
        return [...c.slice(0, 8), c[8] * by, c[9] * by ** 1.08, c[10] * by ** 1.25];
      });
      for (let j = 1; j < shaded.length - 1; j++) out.push(shaded[0], shaded[j], shaded[j + 1]);
    }
  }
  const made = new THREE.BufferGeometry();
  for (const [name, from, size] of [
    ['position', 0, 3],
    ['normal', 3, 3],
    ['uv', 6, 2],
    ['color', 8, 3],
  ] as const) {
    const values = new Float32Array(out.length * size);
    out.forEach((c, i) => {
      for (let j = 0; j < size; j++) values[i * size + j] = c[from + j];
    });
    made.setAttribute(name, new THREE.BufferAttribute(values, size));
  }
  made.name = geometry.name;
  made.computeBoundingBox();
  made.computeBoundingSphere();
  geometry.dispose();
  return made;
}

const ease = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The plaster: a dirty band under every beam, a splash at the foot, no two panels quite alike. */
export function plasterWalls(gable: {
  front: number;
  eaves: number;
  studs: readonly number[];
  rail: number;
}): WeatheredWall[] {
  const panels = (a: number, y: number) =>
    1 +
    (chance(Math.floor(a / 0.93) + (y > gable.eaves ? 90 : 0), y > gable.rail ? 5 : 3) - 0.5) *
      0.09;
  const shades =
    (heads: readonly number[], feet: readonly number[]) =>
    (y: number, _along: number, middle: number, middleY: number) => {
      let by = panels(middle, middleY);
      for (const head of heads) if (middleY < head) by *= 1 - 0.24 * ease(head - 0.24, head, y);
      for (const foot of feet) if (middleY > foot) by *= 1 - 0.15 * ease(foot + 0.18, foot, y);
      return by;
    };
  const steps = (heads: readonly number[], feet: readonly number[]) =>
    [...heads.flatMap((h) => [h, h - 0.08, h - 0.24]), ...feet.flatMap((h) => [h, h + 0.18])].sort(
      (a, b) => a - b
    );
  const wall = (axis: 'x' | 'z', at: number, top: number): WeatheredWall => {
    const heads = [top - 0.82, top - 0.16];
    const feet = [FRAME_BOTTOM + 0.26, top - 0.7];
    return { axis, at, cuts: steps(heads, feet), wider: 0.4, tone: shades(heads, feet) };
  };
  const heads = [HALL_BAY.openTop + 0.13 - 0.82, gable.rail];
  const feet = [
    FRAME_BOTTOM + 0.26,
    HALL_BAY.openTop + 0.13 - 0.7,
    gable.eaves + 0.14,
    gable.rail + 0.13,
  ];
  return [
    wall('x', HALL_SHELL.minX, HALL_SHELL.eaves),
    wall('x', HALL_SHELL.maxX, HALL_SHELL.eaves),
    wall('z', HALL_SHELL.southZ, HALL_SHELL.eaves),
    {
      axis: 'x',
      at: gable.front,
      cuts: steps(heads, feet),
      upright: gable.studs,
      wider: 0.4,
      tone: shades(heads, feet),
    },
  ];
}

/** The brick: rain splashes its foot, soot settles under the eaves. */
export function brickWalls(ground: number, plinthTop: number, wingEaves: number): WeatheredWall[] {
  const foot = (y: number) => 1 - 0.3 * ease(ground + 0.5, ground + 0.05, y);
  const wall = (axis: 'x' | 'z', at: number): WeatheredWall => ({
    axis,
    at,
    cuts: [
      ground + 0.12,
      ground + 0.28,
      ground + 0.5,
      plinthTop - 0.3,
      plinthTop,
      wingEaves - 0.7,
      wingEaves - 0.42,
      wingEaves - 0.2,
    ],
    tone: (y, _a, _m, middleY) =>
      middleY < plinthTop
        ? foot(y) * (1 - 0.16 * ease(plinthTop - 0.3, plinthTop, y))
        : 1 - 0.3 * ease(wingEaves - 0.7, wingEaves - 0.2, y),
  });
  return [
    wall('x', HALL_SHELL.minX - 0.1),
    wall('x', HALL_SHELL.maxX + 0.1),
    wall('x', HALL_BAY.front - 0.1),
    wall('z', 32),
    wall('z', HALL_SHELL.southZ + 0.1),
  ];
}

// ---------------------------------------------------------------------------
// Ironwork
// ---------------------------------------------------------------------------

/** A cast bracket between a column and its beam: one plate, three whole holes. */
export function castSpandrel(span: number, rise: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0, rise);
  shape.lineTo(span, rise);
  shape.quadraticCurveTo(span * 0.3, rise * 0.6, 0, 0);
  for (const [u, v, r] of [
    [0.24, 0.66, 0.11],
    [0.5, 0.86, 0.055],
    [0.1, 0.35, 0.05],
  ] as const) {
    const hole = new THREE.Path();
    hole.absarc(span * u, rise * v, (r * rise) / 0.72, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

/** A round pipe between two points, open at its ends. */
function pipe(batch: RailwayGeometry, a: V3, b: V3, radius: number, colour: string) {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const way = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(radius, radius, way.length(), 8, 1, true);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())
  );
  batch.add(geometry.translate(...from.add(to).multiplyScalar(0.5).toArray()), colour);
}

// ---------------------------------------------------------------------------
// The canopy
// ---------------------------------------------------------------------------

export interface CanopySize {
  readonly columnX: number;
  readonly edgeX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly columnTop: number;
  readonly wallY: number;
  readonly edgeY: number;
}
/** The canopy meets the timber frame here, and dies into the wing's roof north of the hall. */
export const CANOPY_WALL_X = HALL_SHELL.maxX + 0.055;
export const CANOPY_ROOF_X = 148.36;
/** Beams north of this run into the wing's roof, the others end on the hall's wall. */
export const canopyBeamStart = (z: number) =>
  z < HALL_SHELL.wingZ ? HALL_SHELL.maxX - 0.3 : CANOPY_WALL_X;

const VALANCE = { pitch: 0.152, wide: 0.147, long: 0.51 } as const;

/**
 * Separate boards with rounded feet; a notch in each edge makes a pierced diamond
 * between neighbours. `at(t, y, side)` places a point along the edge; side 1 is outside.
 */
function valance(
  paint: Faces,
  length: number,
  at: (t: number, y: number, side: 0 | 1, step: number) => V3,
  out: V3,
  colour: string,
  seed: number
) {
  const back: V3 = [-out[0], 0, -out[2]];
  const count = Math.round(length / VALANCE.pitch);
  const pitch = length / count;
  const w = pitch - 0.005;
  for (let i = 0; i < count; i++) {
    const c = tone(colour, 0.95 + 0.09 * chance(i, seed));
    const from = i * pitch + 0.0025;
    // Every other board stands a finger's breadth further out.
    const step = i % 2 ? 0.007 : 0;
    const foot: readonly (readonly [number, number])[] = [
      [0, -0.374],
      [0, -0.435],
      [w * 0.15, -0.483],
      [w * 0.5, -VALANCE.long],
      [w * 0.85, -0.483],
      [w, -0.435],
      [w, -0.374],
    ];
    const parts = [
      [
        [0, 0],
        [w, 0],
        [w, -0.33],
        [0, -0.33],
      ],
      [
        [0, -0.33],
        [w, -0.33],
        [w - 0.021, -0.352],
        [0.021, -0.352],
      ],
      [
        [0.021, -0.352],
        [w - 0.021, -0.352],
        [w, -0.374],
        [0, -0.374],
      ],
      foot,
    ];
    for (const [side, way] of [
      [1, out],
      [0, back],
    ] as const)
      for (const part of parts)
        paint.face(
          part.map(([t, y]) => at(from + t, y, side, step)),
          c,
          way
        );
    for (let k = 1; k < 5; k++) {
      const [a, b] = [foot[k], foot[k + 1]];
      paint.face(
        [
          at(from + a[0], a[1], 0, step),
          at(from + b[0], b[1], 0, step),
          at(from + b[0], b[1], 1, step),
          at(from + a[0], a[1], 1, step),
        ],
        c,
        [0, -1, 0]
      );
    }
  }
}

/** Everything of platform 1's canopy above its columns and beams. */
export function finishedCanopy(
  b: Batches,
  colours: Colours,
  size: CanopySize,
  columns: readonly number[],
  floor: number
) {
  const { columnX, edgeX, minZ, maxZ, columnTop, wallY, edgeY } = size;
  const paint = new Faces();
  const wing = HALL_SHELL.wingZ;
  const fall = (wallY - edgeY) / (edgeX - CANOPY_WALL_X);
  const top = (x: number) => edgeY + (edgeX - x) * fall;
  const green = tone(colours.green);
  const iron = tone(colours.iron);
  // The sheet, in two widths: past the hall it runs back into the wing's roof.
  for (const [z0, z1, from] of [
    [minZ, wing, CANOPY_ROOF_X],
    [wing, maxZ, CANOPY_WALL_X],
  ] as const) {
    paint.face(
      [
        [from, top(from), z0],
        [from, top(from), z1],
        [edgeX, edgeY, z1],
        [edgeX, edgeY, z0],
      ],
      tone(colours.canopyRoof),
      [0, 1, 0]
    );
    // Lead dressed up the wall.
    paint.face(
      [
        [from, top(from) + 0.09, z0],
        [from, top(from) + 0.09, z1],
        [from + 0.3, top(from + 0.3) + 0.012, z1],
        [from + 0.3, top(from + 0.3) + 0.012, z0],
      ],
      tone(colours.canopyRoof, 0.8),
      [0, 1, 0]
    );
  }
  for (let z = minZ + 0.45; z < maxZ; z += 0.9) {
    const from = z < wing ? CANOPY_ROOF_X : CANOPY_WALL_X;
    const slope = (
      y0: number,
      y1: number,
      z0: number,
      z1: number,
      colour: THREE.Color,
      way: V3,
      shade?: V3
    ) =>
      paint.face(
        way[1]
          ? [
              [from, top(from) + y1, z0],
              [from, top(from) + y1, z1],
              [edgeX, edgeY + y1, z1],
              [edgeX, edgeY + y1, z0],
            ]
          : [
              [from, top(from) + y0, z0],
              [from, top(from) + y1, z0],
              [edgeX, edgeY + y1, z0],
              [edgeX, edgeY + y0, z0],
            ],
        colour,
        way,
        shade
      );
    // The glazing bar above, and under the boards the purlin that carries them.
    slope(0, 0.05, z - 0.024, z + 0.024, green, [0, 1, 0]);
    slope(0, 0.05, z - 0.024, z, green, [0, 0, -1]);
    slope(0, 0.05, z + 0.024, z, green, [0, 0, 1]);
    const beam = tone(colours.soffit, 0.86);
    slope(-0.06, -0.15, z - 0.032, z + 0.032, beam, [0, -1, 0]);
    // Close under the roof no sun can reach their sides, but the shadow map lets it
    // through in waves: they are shaded as if they looked down.
    slope(-0.15, -0.06, z - 0.032, z, beam, [0, 0, -1], [0, -0.95, -0.31]);
    slope(-0.15, -0.06, z + 0.032, z, beam, [0, 0, 1], [0, -0.95, 0.31]);
  }
  // Narrow boards along the platform, butted on the purlins, each its own shade.
  const inner = 0.15;
  const rows = Math.round((edgeX - CANOPY_ROOF_X) / inner);
  const [z0, z1] = [minZ + 0.02, maxZ - 0.02];
  for (let r = 0; r < rows; r++) {
    const [x1, x0] = [edgeX - r * inner, edgeX - (r + 1) * inner + 0.009];
    const stop = x1 <= CANOPY_WALL_X ? wing : z1;
    let z = z0;
    for (let k = 0; z < stop - 0.01; k++) {
      // Lengths of three to five bays.
      const bays = k === 0 ? 1 + Math.floor(chance(r, 31) * 4) : 4 + Math.floor(chance(r, k) * 3);
      const next = Math.min(stop, minZ + 0.45 + (Math.round((z - minZ - 0.45) / 0.9) + bays) * 0.9);
      const c = tone(colours.soffit, 0.9 + 0.12 * chance(r * 3 + k, 17));
      paint.face(
        [
          [x0, top(x0) - 0.06, z],
          [x1, top(x1) - 0.06, z],
          [x1, top(x1) - 0.06, next - 0.006],
          [x0, top(x0) - 0.06, next - 0.006],
        ],
        c,
        [0, -1, 0]
      );
      z = next;
    }
  }
  // The shade in the joints.
  for (const [a, c, from] of [
    [minZ, wing, CANOPY_ROOF_X],
    [wing, maxZ, CANOPY_WALL_X],
  ] as const)
    paint.face(
      [
        [from, top(from) - 0.054, a],
        [edgeX, edgeY - 0.054, a],
        [edgeX, edgeY - 0.054, c],
        [from, top(from) - 0.054, c],
      ],
      tone(colours.soffit, 0.3),
      [0, -1, 0]
    );

  // The edge: a green fascia, a half-round gutter on it, the valance below.
  paint.box(
    [edgeX - 0.02, edgeY - 0.12, minZ],
    [edgeX + 0.045, edgeY + 0.04, maxZ],
    green,
    '+x -x +y -y -z +z'
  );
  const [gx, gy, gr] = [edgeX + 0.108, edgeY + 0.02, 0.06];
  const trough = 6;
  for (const [r, sign] of [
    [gr, 1],
    [gr - 0.008, -1],
  ] as const)
    for (let k = 0; k < trough; k++) {
      const [a, c] = [k, k + 1].map((i) => Math.PI + (Math.PI * i) / trough);
      const m = (a + c) / 2;
      paint.face(
        [
          [gx + r * Math.cos(a), gy + r * Math.sin(a), minZ - 0.03],
          [gx + r * Math.cos(c), gy + r * Math.sin(c), minZ - 0.03],
          [gx + r * Math.cos(c), gy + r * Math.sin(c), maxZ + 0.03],
          [gx + r * Math.cos(a), gy + r * Math.sin(a), maxZ + 0.03],
        ],
        iron,
        [sign * Math.cos(m), sign * Math.sin(m), 0]
      );
    }
  for (const z of [minZ - 0.03, maxZ + 0.03])
    paint.face(
      Array.from({ length: trough + 1 }, (_, k): V3 => {
        const a = Math.PI + (Math.PI * k) / trough;
        return [gx + gr * Math.cos(a), gy + gr * Math.sin(a), z];
      }),
      iron,
      [0, 0, z < 50 ? -1 : 1]
    );
  valance(
    paint,
    maxZ - minZ,
    (t, y, side, step) => [edgeX - 0.014 + 0.022 * side + step, edgeY + y, minZ + t],
    [1, 0, 0],
    colours.cream,
    1
  );
  for (const [z, way] of [
    [minZ, -1],
    [maxZ, 1],
  ] as const) {
    const from = way < 0 ? CANOPY_ROOF_X + 0.1 : CANOPY_WALL_X;
    valance(
      paint,
      edgeX - 0.02 - from,
      (t, y, side, step) => [
        from + t,
        top(from + t) + 0.03 + y * 0.88,
        z + way * (0.022 * side + step - 0.011),
      ],
      [0, 0, way],
      colours.cream,
      2 + way
    );
  }

  // Each beam sits on a cast shoe bolted to the frame.
  const seat = columnTop + 0.13;
  for (const z of columns) {
    if (z < wing) continue;
    const x = CANOPY_WALL_X;
    const side: V3[] = [
      [x, seat, z],
      [x + 0.3, seat, z],
      [x + 0.3, seat - 0.045, z],
      [x + 0.16, seat - 0.1, z],
      [x + 0.055, seat - 0.27, z],
      [x, seat - 0.27, z],
    ];
    for (const s of [-1, 1]) {
      const cheek = side.map(([px, py]): V3 => [px, py, z + s * 0.05]);
      paint.face(cheek, iron, [0, 0, s]);
    }
    for (let k = 1; k < 5; k++) {
      const [p, q] = [side[k], side[k + 1]];
      paint.face(
        [
          [p[0], p[1], z - 0.05],
          [q[0], q[1], z - 0.05],
          [q[0], q[1], z + 0.05],
          [p[0], p[1], z + 0.05],
        ],
        iron,
        [1, -0.6, 0]
      );
    }
    paint.box(
      [x - 0.02, seat - 0.34, z - 0.085],
      [x + 0.022, seat + 0.03, z + 0.085],
      iron,
      '+x -y +y -z +z'
    );
  }
  paint.into(b.paint);

  // Rain goes from the gutter through the boards and down the back of three columns.
  for (const z of [columns[1], columns[4], columns[6]]) {
    const [px, pz] = [columnX + 0.15, z + 0.06];
    pipe(b.paint, [gx, gy - 0.05, pz], [gx - 0.02, edgeY - 0.17, pz], 0.036, colours.iron);
    pipe(b.paint, [gx - 0.02, edgeY - 0.15, pz], [px, columnTop - 0.13, pz], 0.034, colours.iron);
    pipe(b.paint, [px, columnTop - 0.11, pz], [px, floor + 0.5, pz], 0.034, colours.iron);
    pipe(b.paint, [px, floor + 0.52, pz], [px + 0.05, floor + 0.44, pz], 0.036, colours.iron);
    for (const y of [floor + 1.1, floor + 2.4]) {
      b.paint.cylinder(0.044, 0.044, 0.05, [px, y, pz], colours.iron, 8);
      b.paint.span([columnX, y - 0.012, pz - 0.012], [px, y + 0.012, pz + 0.012], colours.iron);
    }
  }
}

// ---------------------------------------------------------------------------
// Eaves and gables
// ---------------------------------------------------------------------------

/** Boards under a roof that oversails, from `x0` to `x1`, up both slopes from the eaves to the ridge. */
function boardedSlopes(
  paint: Faces,
  along: 'x' | 'z',
  span: readonly [number, number],
  middle: number,
  half: number,
  eaves: number,
  pitch: number,
  under: number,
  wide: number,
  colour: string,
  seed: number
) {
  const slope = half / Math.cos(pitch);
  const rows = Math.round(slope / wide);
  const drop = under / Math.cos(pitch);
  const spot = (run: number, s: number, up: number, side: number): V3 => {
    const across = middle + side * (half - s * Math.cos(pitch));
    const y = eaves + s * Math.sin(pitch) - drop + up;
    return along === 'x' ? [run, y, across] : [across, y, run];
  };
  for (const side of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      const s0 = (r * slope) / rows;
      const s1 = ((r + 1) * slope) / rows - 0.009;
      paint.face(
        [
          spot(span[0], s0, 0, side),
          spot(span[1], s0, 0, side),
          spot(span[1], s1, 0, side),
          spot(span[0], s1, 0, side),
        ],
        tone(colour, 0.86 + 0.24 * chance(r + side * 40, seed)),
        [0, -1, 0]
      );
    }
    paint.face(
      [
        spot(span[0], 0, 0.006, side),
        spot(span[1], 0, 0.006, side),
        spot(span[1], slope, 0.006, side),
        spot(span[0], slope, 0.006, side),
      ],
      tone(colour, 0.32),
      [0, -1, 0]
    );
  }
}

export interface GableSize {
  readonly front: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly eaves: number;
  /** The roof's own half width and pitch, overhang included. */
  readonly half: number;
  readonly pitch: number;
  readonly roofFront: number;
  readonly back: number;
  /** Half the crest panel over the door, and the rail it stands on. */
  readonly crest: number;
  readonly rail: number;
}
/** The gable's studs, on the same pitch as the panels below. */
export const gableStuds = (g: Pick<GableSize, 'minZ' | 'maxZ'>): number[] => {
  const at: number[] = [];
  for (let z = g.minZ + 0.95; z < g.maxZ - 0.5; z += 0.95) at.push(z);
  return at;
};

/** The street gable: plaster up to the boards, studs that run up behind a raking rafter. */
export function finishedGable(b: Batches, colours: Colours, g: GableSize) {
  const paint = new Faces();
  const { front, minZ, maxZ, eaves, half, pitch } = g;
  const middle = (minZ + maxZ) / 2;
  const slope = Math.tan(pitch);
  const under = 0.05;
  const roof = (z: number) =>
    eaves + (half - Math.abs(z - middle)) * slope - under / Math.cos(pitch);
  const wall = roof(minZ);
  // Counter-clockwise seen from the street, x falling toward the eye.
  b.render.polygon(
    [
      [front, eaves, minZ],
      [front, eaves, maxZ],
      [front, wall, maxZ],
      [front, roof(middle), middle],
      [front, wall, minZ],
    ],
    colours.render,
    [0, 0, 1]
  );
  const cheeks = new Faces();
  for (const [z, way] of [
    [minZ, -1],
    [maxZ, 1],
  ] as const)
    cheeks.face(
      [
        [front, eaves, z],
        [g.back, eaves, z],
        [g.back, wall, z],
        [front, wall, z],
      ],
      tone(colours.render),
      [0, 0, way]
    );
  cheeks.into(b.render);
  const green = tone(colours.green);
  const deep = 0.2;
  // The rafter against the plaster.
  for (const side of [-1, 1]) {
    const foot = middle + (side * (maxZ - minZ)) / 2;
    const points = (x: number): V3[] => [
      [x, roof(foot), foot],
      [x, roof(middle), middle],
      [x, roof(middle) - deep / Math.cos(pitch), middle],
      [x, roof(foot) - deep / Math.cos(pitch), foot],
    ];
    paint.face(points(front - 0.075), green, [-1, 0, 0]);
    const [p, q] = [points(front - 0.075), points(front)];
    paint.face([p[2], p[3], q[3], q[2]], green, [0, -1, 0]);
    paint.face([p[3], p[0], q[0], q[3]], green, [0, 0, side]);
    // A fascia closes the eave from the bargeboard back to the hall's own.
    const eave = middle + side * half;
    paint.box(
      [g.roofFront, eaves - 0.24, eave - 0.03],
      [g.back - 0.03, eaves + 0.02, eave + 0.03],
      green,
      '-x -y +y -z +z'
    );
  }
  for (const z of gableStuds(g)) {
    const [y0, y1] = [
      eaves + 0.14,
      roof(Math.abs(z - middle) + 0.07 + middle) - deep / Math.cos(pitch) + 0.06,
    ];
    if (y1 - y0 < 0.15) continue;
    // The middle two carry the crest's panel and stop at the rail under it.
    const top = Math.abs(z - middle) < g.crest ? g.rail : y1;
    paint.box([front - 0.06, y0, z - 0.07], [front, top, z + 0.07], green, '-x -z +z');
  }
  boardedSlopes(
    paint,
    'x',
    [g.roofFront, g.back],
    middle,
    half,
    eaves,
    pitch,
    under,
    0.17,
    colours.soffit,
    11
  );
  paint.into(b.paint);
}

/** Closes the eaves of a hipped roof with three boards from the fascia to the wall. */
export function boardedEaves(
  b: Batches,
  colours: Colours,
  sides: readonly {
    axis: 'x' | 'z';
    wall: number;
    edge: number;
    from: number;
    to: number;
    eaves: number;
  }[]
) {
  const paint = new Faces();
  sides.forEach(({ axis, wall, edge, from, to, eaves }, i) => {
    const way = Math.sign(edge - wall);
    const [out, in_] = [edge - way * 0.03, wall];
    for (let k = 0; k < 3; k++) {
      const at = (t: number, along: number, up = 0): V3 => {
        const n = out + (in_ - out) * t;
        const y = eaves - 0.21 + 0.17 * t + up;
        return axis === 'x' ? [n, y, along] : [along, y, n];
      };
      const [t0, t1] = [k / 3, (k + 1) / 3 - 0.03];
      paint.face(
        [at(t0, from), at(t0, to), at(t1, to), at(t1, from)],
        tone(colours.soffit, 0.84 + 0.12 * chance(i, k)),
        [0, -1, 0]
      );
      if (k === 0)
        paint.face(
          [at(0, from, 0.005), at(0, to, 0.005), at(1, to, 0.005), at(1, from, 0.005)],
          tone(colours.soffit, 0.3),
          [0, -1, 0]
        );
    }
  });
  paint.into(b.paint);
}

export interface ShelterSize {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly eaves: number;
}

/** Platform 2's roof ends: closed on both faces, their studs between a tie and two rafters. */
export function finishedShelterEnds(b: Batches, colours: Colours, s: ShelterSize) {
  const pitch = THREE.MathUtils.degToRad(40);
  const half = (s.maxX - s.minX) / 2 + 0.4;
  const middle = (s.minX + s.maxX) / 2;
  const slope = Math.tan(pitch);
  const under = 0.06;
  const paint = new Faces();
  const plaster = new Faces();
  const iron = tone(colours.iron);
  const cream = tone(colours.gableRender);
  const drop = under + 0.012;
  const roof = (x: number) => s.eaves + (half - Math.abs(x - middle)) * slope - drop;
  const reach = (s.maxX - s.minX) / 2 + 0.1;
  const deep = 0.15 / Math.cos(pitch);
  for (const z of [s.minZ, s.maxZ]) {
    const wall: V3[] = [
      [middle - reach, s.eaves, z],
      [middle + reach, s.eaves, z],
      [middle + reach, roof(middle + reach), z],
      [middle, roof(middle), z],
      [middle - reach, roof(middle - reach), z],
    ];
    // One tie through both faces.
    paint.box(
      [middle - reach, s.eaves - 0.08, z - 0.085],
      [middle + reach, s.eaves + 0.08, z + 0.085],
      iron,
      '-z +z +y -y -x +x'
    );
    for (const way of [-1, 1]) {
      // Two skins a hand apart, so that neither shows through the other.
      const skin = z + way * 0.02;
      plaster.face(
        wall.map(([x, y]): V3 => [x, y, skin]),
        cream,
        [0, 0, way]
      );
      const face = z + way * 0.085;
      for (const side of [-1, 1]) {
        const p = (x: number, down: number, zz: number): V3 => [x, roof(x) - down, zz];
        const [x0, x1] = [middle + side * reach, middle];
        paint.face([p(x0, 0, face), p(x1, 0, face), p(x1, deep, face), p(x0, deep, face)], iron, [
          0,
          0,
          way,
        ]);
        paint.face(
          [p(x0, deep, face), p(x1, deep, face), p(x1, deep, skin), p(x0, deep, skin)],
          iron,
          [0, -1, 0]
        );
      }
      for (const dx of [-1.05, -0.35, 0.35, 1.05]) {
        const y1 = roof(middle + Math.abs(dx) + 0.05) - deep + 0.05;
        const f = z + way * 0.07;
        paint.box(
          [middle + dx - 0.05, s.eaves + 0.08, Math.min(skin, f)],
          [middle + dx + 0.05, y1, Math.max(skin, f)],
          iron,
          `${way > 0 ? '+z' : '-z'} -x +x`
        );
      }
    }
  }
  plaster.into(b.render);
  // The sarking in boards, over the old plain sheet.
  boardedSlopes(
    paint,
    'z',
    [s.minZ - 0.35, s.maxZ + 0.35],
    middle,
    half,
    s.eaves,
    pitch,
    under * Math.cos(pitch) + 0.006,
    0.16,
    colours.timber,
    23
  );
  paint.into(b.paint);
}

/** A thin frame round a print on the shelter's screen, whose face looks to -x at `x`. */
export function printFrame(
  b: Batches,
  x: number,
  y: number,
  z: number,
  wide: number,
  high: number,
  colour: string
) {
  const [w, h, t] = [wide / 2, high / 2, 0.035];
  for (const [y0, y1, z0, z1] of [
    [h, h + t, -w - t, w + t],
    [-h - t, -h, -w - t, w + t],
    [-h, h, -w - t, -w],
    [-h, h, w, w + t],
  ])
    b.paint.span([x - 0.03, y + y0, z + z0], [x, y + y1, z + z1], colour);
}

// ---------------------------------------------------------------------------
// The platform's edge
// ---------------------------------------------------------------------------

export interface PlatformEdge {
  readonly minZ: number;
  readonly maxZ: number;
  /** The outer face of the coping, its inner edge, and which way the track lies. */
  readonly outer: number;
  readonly inner: number;
  readonly toTrack: 1 | -1;
  readonly deck: number;
  readonly floor: number;
  /** The coping and its line alone, as on a ramp. */
  readonly bare?: boolean;
}
/** A coping stone, joint included. */
export const COPING_STONE = 0.92;
/** The mean of that slab in the picture times the paving's own colour, linear: what a tint is divided by. */
const FLAG_MEAN = [0.432, 0.35, 0.235] as const;
const onStone = (hex: string, by = 1) => {
  const c = tone(hex, by);
  return new THREE.Color(c.r / FLAG_MEAN[0], c.g / FLAG_MEAN[1], c.b / FLAG_MEAN[2]);
};

/** Coping stones that can be counted, a worn white line on them, blister slabs, a yellow line in lengths. */
export function finishedEdge(b: Batches, colours: Colours, e: PlatformEdge, seed: number) {
  const stone = new Faces();
  const paint = new Faces();
  const { outer, inner, toTrack, deck, floor } = e;
  const up: V3 = [0, 1, 0];
  const strip = (
    into: Faces,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    c: THREE.Color,
    uv?: readonly number[]
  ) =>
    into.face(
      [
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ],
      c,
      up,
      undefined,
      uv
    );
  const plain = (a: number, b_: number, k: number) => {
    // Any piece of one slab's face, so that no joint of the picture crosses the stone.
    const { u, v, wide, high } = FLAG_FACE;
    const du = Math.min(wide, a);
    const dv = Math.min(high, b_);
    const [u0, v0] = [u + chance(k, 1) * (wide - du), v + chance(k, 2) * (high - dv)];
    return [u0, v0, u0, v0 + dv, u0 + du, v0 + dv, u0 + du, v0];
  };
  // The bed the stones lie on: what shows in the joints.
  b.paint.span(
    [Math.min(outer - toTrack * 0.007, inner), deck, e.minZ],
    [Math.max(outer - toTrack * 0.007, inner), floor + 0.012, e.maxZ],
    '#6f6757'
  );
  const top = floor + 0.02;
  const count = Math.round((e.maxZ - e.minZ) / COPING_STONE);
  const pitch = (e.maxZ - e.minZ) / count;
  const line = [outer - toTrack * 0.1, outer - toTrack * 0.22];
  const [l0, l1] = [Math.min(...line), Math.max(...line)];
  const [x0, x1] = [Math.min(outer, inner), Math.max(outer, inner)];
  for (let i = 0; i < count; i++) {
    const z0 = e.minZ + i * pitch + (i ? 0.004 : 0);
    const z1 = e.minZ + (i + 1) * pitch - (i < count - 1 ? 0.004 : 0);
    const c = onStone(colours.coping, 0.86 + 0.2 * chance(i, seed));
    strip(stone, x0, x1, z0, z1, top, c, plain(0.84, 0.5, i + seed * 100));
    stone.face(
      [
        [outer, deck, z0],
        [outer, top, z0],
        [outer, top, z1],
        [outer, deck, z1],
      ],
      c.clone().multiplyScalar(0.9),
      [toTrack, 0, 0],
      undefined,
      [0, 1, 2, 3].map(() => [FLAG_FACE.u + 0.2, FLAG_FACE.v + 0.2]).flat()
    );
    // The line is painted by the yard and worn by feet: strong here, thin there.
    const parts = 1 + Math.floor(chance(i, seed + 5) * 2.4);
    for (let k = 0; k < parts; k++) {
      const worn = chance(i * 5 + k, seed + 9);
      if (worn > 0.94) continue;
      const w = tone('#e6e2d6').lerp(tone(colours.coping, 0.9), worn * 0.62);
      const [a, d] = [z0 + ((z1 - z0) * k) / parts, z0 + ((z1 - z0) * (k + 1)) / parts];
      strip(paint, l0, l1, a, d - (k < parts - 1 ? 0.012 : 0), top + 0.007, w);
    }
  }
  if (e.bare) {
    stone.into(b.paving, false);
    paint.into(b.paint);
    return;
  }
  const side = inner - toTrack * 0.65;
  const [t0, t1] = [Math.min(inner, side), Math.max(inner, side)];
  const [from, to] = [e.minZ + 0.3, e.maxZ - 0.3];
  b.paint.span([t0, floor, from], [t1, floor + 0.004, to], '#6f6757');
  const slabs = Math.round((to - from) / 0.6);
  for (let i = 0; i < slabs; i++) {
    const [a, d] = [from + ((to - from) * i) / slabs, from + ((to - from) * (i + 1)) / slabs];
    const c = onStone(colours.tactile, 0.88 + 0.16 * chance(i, seed + 13));
    strip(stone, t0, t1, a + 0.004, d - 0.004, floor + 0.01, c, plain(0.55, 0.5, i + seed * 300));
  }
  const yellow = [side - toTrack * 0.1, side];
  const pieces = Math.round((to - from) / 1.5);
  for (let i = 0; i < pieces; i++) {
    const [a, d] = [from + ((to - from) * i) / pieces, from + ((to - from) * (i + 1)) / pieces];
    const c = tone(colours.safetyLine, 0.78 + 0.22 * chance(i, seed + 21));
    paint.box(
      [Math.min(...yellow), floor, a],
      [Math.max(...yellow), floor + 0.01, d],
      c,
      '+y -x +x'
    );
  }
  stone.into(b.paving, false);
  paint.into(b.paint);
}
