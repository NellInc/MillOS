/**
 * endHills: the hedges that stand on the near hills, as plain lines.
 *
 * The fields' edges were a dark band painted on the ground. Here the boundary between
 * two holdings is followed over the same map the paint is made from (`holdingAt`), cut
 * where a farmer leaves an opening, and handed on as runs of points: `hillGrove.ts`
 * grows leaf on them, `hillCountry.ts` stamps them into the dress texture, where the
 * ground reads their foot and their shadow, and hangs a gate in the narrow openings.
 * West of the village one more hedge runs along the foot of the hill, where the lawn
 * ends, with the same openings.
 *
 * Pure numbers: no three, no store.
 */
import { hash, holdingAt, noise, smooth } from './hillMaps';

export const HILL_HEDGES = {
  /** Radii between which hedges stand, metres from the mill; the paint goes on beyond. */
  ring: [287, 460],
  /** Grid on which the boundaries are followed, metres. */
  step: 4,
  /** Metres between two points of a run: close to, half way up, on the crest. */
  spacing: [2.5, 4.5, 6.5],
  spacingFrom: [338, 392],
  /** Heights, metres: laid this winter, let go a few years, grown out. */
  heights: [1.55, 2.1, 3],
  /** Openings: a gate's width, and how often a run of 40 m has one. */
  gate: 4.4,
  gateShare: 0.5,
  /** The hedge at the hill's foot, west of the village: angles it runs between (rad, past PI). */
  foot: { from: 2.42, to: 3.78, radius: 291, stray: 5 },
} as const;

export interface HedgePoint {
  readonly x: number;
  readonly z: number;
  /** Metres from the ground to the top of the leaf, and across at the foot. */
  readonly height: number;
  readonly width: number;
}
export type HedgeRun = readonly HedgePoint[];
export interface HedgeGate {
  readonly x: number;
  readonly z: number;
  /** Turn of the gate's own length, as `HillDressGate`. */
  readonly yaw: number;
}
export interface HillHedges {
  readonly runs: HedgeRun[];
  readonly gates: HedgeGate[];
  /** The whole boundaries, openings and all: where hedgerow trees stand. */
  readonly lines: Array<Array<readonly [number, number]>>;
}

type Point = readonly [number, number];

/** Every boundary between two holdings in the ring, each a line from one corner to the next. */
function traceBoundaries(): Point[][] {
  const [inner, outer] = HILL_HEDGES.ring;
  const step = HILL_HEDGES.step;
  const half = Math.ceil((outer + step * 2) / step);
  const M = half * 2 + 1;
  const at = (i: number) => (i - half) * step;
  const ids = new Int32Array(M * M).fill(-1);
  const within = (i: number, j: number) => {
    const r = Math.hypot(at(i), at(j));
    return r > inner - step * 2 && r < outer + step * 2;
  };
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      if (ids[j * M + i] >= 0 || !within(i, j)) continue;
      const { id, edge } = holdingAt(at(i), at(j));
      ids[j * M + i] = id;
      // Well inside a holding its neighbours need no asking.
      const clear = Math.floor((edge * 0.6) / step);
      for (let v = j; v <= Math.min(M - 1, j + clear); v++)
        for (let u = Math.max(0, i - clear); u <= Math.min(M - 1, i + clear); u++)
          if (within(u, v)) ids[v * M + u] = id;
    }
  const nodes = new Map<number, { p: Point; to: number[] }>();
  const node = (key: number, p: () => Point) => {
    let n = nodes.get(key);
    if (!n) nodes.set(key, (n = { p: p(), to: [] }));
    return n;
  };
  /** Where the boundary crosses the grid line from a to b, or null. */
  const crossing = (i: number, j: number, across: boolean): number | null => {
    const a = ids[j * M + i];
    const b = across ? ids[j * M + i + 1] : ids[(j + 1) * M + i];
    if (a < 0 || b < 0 || a === b) return null;
    const key = (j * M + i) * 2 + (across ? 0 : 1);
    node(key, () => {
      let lo = 0,
        hi = 1;
      for (let k = 0; k < 4; k++) {
        const t = (lo + hi) / 2;
        const id = holdingAt(at(i) + (across ? t * step : 0), at(j) + (across ? 0 : t * step)).id;
        if (id === a) lo = t;
        else hi = t;
      }
      const t = (lo + hi) / 2;
      return [at(i) + (across ? t * step : 0), at(j) + (across ? 0 : t * step)];
    });
    return key;
  };
  const join = (a: number, b: number) => {
    nodes.get(a)!.to.push(b);
    nodes.get(b)!.to.push(a);
  };
  for (let j = 0; j < M - 1; j++)
    for (let i = 0; i < M - 1; i++) {
      const cut = [
        crossing(i, j, true),
        crossing(i, j + 1, true),
        crossing(i, j, false),
        crossing(i + 1, j, false),
      ].filter((key): key is number => key !== null);
      if (cut.length === 2) join(cut[0], cut[1]);
      else if (cut.length > 2) {
        const corner = -(j * M + i) - 1;
        const points = cut.map((key) => nodes.get(key)!.p);
        node(corner, () => [
          points.reduce((sum, p) => sum + p[0], 0) / points.length,
          points.reduce((sum, p) => sum + p[1], 0) / points.length,
        ]);
        for (const key of cut) join(key, corner);
      }
    }
  const lines: Point[][] = [];
  const walked = new Set<string>();
  const edge = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  for (const [start, from] of nodes) {
    if (from.to.length === 2) continue;
    for (const first of from.to) {
      if (walked.has(edge(start, first))) continue;
      const line: Point[] = [from.p];
      let last = start,
        here = first;
      for (;;) {
        walked.add(edge(last, here));
        const n = nodes.get(here)!;
        line.push(n.p);
        if (n.to.length !== 2) break;
        const next = n.to[0] === last ? n.to[1] : n.to[0];
        last = here;
        here = next;
      }
      lines.push(line);
    }
  }
  return lines;
}

/** The hedge along the hill's foot, west of the village, straying a few metres up the slope. */
function footLine(): Point[] {
  const { from, to, radius, stray } = HILL_HEDGES.foot;
  const line: Point[] = [];
  for (let a = from; a <= to; a += 2.5 / radius) {
    const r = radius + (noise(a * 9, 3.1, 71) - 0.35) * stray;
    line.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return line;
}
/** Whether the hill's foot has a hedge of its own at (x, z): the fields' own start above it. */
const footHedged = (x: number, z: number) => {
  const a = Math.atan2(z, x);
  const turn = a < 0 ? a + Math.PI * 2 : a;
  return turn > HILL_HEDGES.foot.from && turn < HILL_HEDGES.foot.to;
};

/** A line's points at even steps, and its length. */
function evenly(line: readonly Point[], spacing: number): Point[] {
  const out: Point[] = [line[0]];
  let left = spacing;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1],
      [bx, bz] = line[i];
    const length = Math.hypot(bx - ax, bz - az);
    let gone = 0;
    while (length - gone >= left) {
      gone += left;
      out.push([ax + ((bx - ax) * gone) / length, az + ((bz - az) * gone) / length]);
      left = spacing;
    }
    left -= length - gone;
  }
  const end = line[line.length - 1];
  const tail = out[out.length - 1];
  if (out.length > 1 && Math.hypot(end[0] - tail[0], end[1] - tail[1]) < spacing * 0.4)
    out[out.length - 1] = end;
  else out.push(end);
  return out;
}

/**
 * Every hedge on the hills. `barred` says where none may stand: a lane, a yard, a wood,
 * the castle, the town.
 */
export function layHillHedges(barred: (x: number, z: number) => boolean): HillHedges {
  const runs: HedgeRun[] = [];
  const gates: HedgeGate[] = [];
  const lines: Point[][] = [];
  const { ring, spacing, spacingFrom, heights, gate, gateShare } = HILL_HEDGES;
  const lay = (line: readonly Point[], foot: boolean) => {
    const [mx, mz] = line[line.length >> 1];
    const reach = Math.hypot(mx, mz);
    const every = spacing[reach < spacingFrom[0] ? 0 : reach < spacingFrom[1] ? 1 : 2];
    const points = evenly(line, every);
    const long = points.length * every;
    if (long < 9) return;
    const seed = Math.round(mx * 3.1) * 31 + Math.round(mz * 2.7);
    // How this one is kept: laid, let go, or grown out into a line of thorns with holes in it.
    const kept = hash(seed, 1, 72);
    const old = !foot && kept > 0.84;
    const tall = old ? heights[2] : kept < 0.45 ? heights[0] : heights[1];
    const open: Array<readonly [number, number]> = [];
    for (let s = 0, n = 0; s < long; s += 46, n++) {
      const from = s + 8 + hash(seed, n, 73) * 26;
      const roll = hash(seed, n, 74);
      if (from + gate + 5 > long) continue;
      if (roll < gateShare) {
        open.push([from, from + gate]);
        const k = Math.min(points.length - 2, Math.round((from + gate / 2) / every));
        const [ax, az] = points[Math.max(0, k - 1)],
          [bx, bz] = points[k + 1];
        const x = (ax + bx) / 2,
          z = (az + bz) / 2;
        if (reach < 400 && !barred(x, z)) gates.push({ x, z, yaw: Math.atan2(bx - ax, bz - az) });
      } else if (roll < gateShare + (old ? 0.5 : 0.24))
        open.push([from, from + (old ? 6 : 2.5) + hash(seed, n, 75) * 6]);
    }
    let run: HedgePoint[] = [];
    const end = () => {
      if (run.length > 2) runs.push(run);
      run = [];
    };
    points.forEach(([x, z], i) => {
      const s = i * every;
      const r = Math.hypot(x, z);
      if (
        r < ring[0] ||
        r > ring[1] ||
        (!foot && r < HILL_HEDGES.foot.radius + 1 && footHedged(x, z)) ||
        open.some(([a, b]) => s > a - every * 0.3 && s < b + every * 0.3) ||
        barred(x, z)
      )
        return end();
      const lump = noise(x / 6, z / 6, 76) * 0.6 + noise(x / 19, z / 19, 77) * 0.4;
      run.push({
        x,
        z,
        height: tall * (0.72 + 0.56 * lump),
        width: (old ? 2.5 : 1.9) * (0.8 + 0.4 * noise(x / 11, z / 11, 78)),
      });
    });
    end();
    lines.push(points);
  };
  for (const line of traceBoundaries()) lay(line, false);
  lay(footLine(), true);
  return { runs, gates, lines };
}

/** Share of a hedge line that carries trees at (x, z): some runs have none, some are full of them. */
export const hedgeTreeShare = (x: number, z: number) =>
  smooth(noise(x / 85, z / 85, 79), 0.25, 0.72);
