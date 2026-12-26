/**
 * WEAR ON THE YARD'S TARMAC (art entry D20): the tyres' polished tracks, paler
 * than the tarmac round them because they have worn the bitumen off its stone;
 * the paver's joins and the slight change of tone from one pass to the next; and
 * two trenches cut and filled again. One geometry of soft-edged strips for both
 * yards, tone and strength on the vertices, so all of it is one draw.
 *
 * The tracks are the vehicles' own: the lorry's wheel lines (`yardWear.ts`) and
 * the yard tractor's round (`yardShunt.ts`). Only the single track across to the
 * drop yard, which that round never uses, is laid by hand down its middle.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { treeSeed } from '../scenery/treeForms';
import { shippingLaneDistance, type GroundRect, type PlanPoint } from './yardGroundLayout';
import {
  LANE_DASH,
  LANE_DASH_TONE,
  RIVER_CROSSING,
  clearOfCrossing,
  riverCrossingBars,
  yardLaneDashes,
} from './yardLaneDashes';
import { dropYardWear } from './dropYardWear';
import { createShuntPose, shuntPose, shuntRoundSeconds } from './yardShunt';
import { yardSlabWear } from './yardSlabWear';
import { buildYardWearLayout, TRUCK_WHEEL_LINES } from './yardWear';

/** Linear tones: stone the tyres have bared, a mat laid later or earlier, and bitumen. */
const TONE = { worn: 0.13, paler: 0.13, darker: 0.02, bitumen: 0.008 } as const;

export interface WearStrip {
  readonly points: readonly PlanPoint[];
  readonly width: number;
  /** Metres each edge takes to fade, inside the width. */
  readonly soft: number;
  /** Linear: one grey, or paint's own colour. */
  readonly tone: number | readonly [number, number, number];
  readonly strength: number;
  /** How much of it comes and goes along its length. */
  readonly broken: number;
  /** A straight strip needs only every nth of its points once it is cut to the tarmac. */
  readonly every?: number;
  /** Fades out at its two ends, rather than stopping square. */
  readonly tapered?: boolean;
}

/** The drop yard's hardstanding, laid in passes; and the drop yard's own frame (`TRAILER_DROP_YARD`). */
const HARDSTANDING: GroundRect = {
  minX: -87.4,
  maxX: -60.7,
  // finPaving: the passes run on through the bays, which are the same tarmac.
  minZ: artOn('finPaving') ? 20.3 : 50.2,
  maxZ: 78.8,
};
const DROP_YARD = { x: -78, z: 35 } as const;
const PASS = 3.8;
/** The middle of the single track, from the turning circle to the hardstanding. */
const TRACK: readonly PlanPoint[] = [
  [-3, 74.3],
  [-17, 74.3],
  [-20.5, 75],
  [-24, 76.5],
  [-27.5, 77.05],
  [-60, 77.05],
  [-72, 76.2],
];
const WHEEL_AT = 0.95;
/** The mill's lorry on its one line through the wash (ART D8), and on round the way out. */
const WASH_RUNS: readonly (readonly PlanPoint[])[] = artOn('D8')
  ? [
      [
        [-12.4, 69.4],
        [-12.4, 76.2],
      ],
      [
        [-12.4, 89.2],
        [-12.4, 92.6],
        [-10.8, 97],
        [-7, 99.8],
        [-1.2, 101],
      ],
    ]
  : [];

const between = (a: PlanPoint, b: PlanPoint): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** A line walked at an even step, with its corners rounded. */
function walked(line: readonly PlanPoint[], step: number): PlanPoint[] {
  let points = line;
  for (let pass = 0; pass < 2; pass += 1)
    points = points.flatMap((p, i): PlanPoint[] => {
      const q = points[i + 1];
      if (!q) return [p];
      const cut = (t: number): PlanPoint => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      return i === 0
        ? [p, cut(0.75)]
        : i === points.length - 2
          ? [cut(0.25)]
          : [cut(0.25), cut(0.75)];
    });
  const out: PlanPoint[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [p, q] = [points[i], points[i + 1]];
    const parts = Math.max(1, Math.round(between(p, q) / step));
    for (let k = 0; k < parts; k += 1)
      out.push([p[0] + ((q[0] - p[0]) * k) / parts, p[1] + ((q[1] - p[1]) * k) / parts]);
  }
  out.push(points[points.length - 1]);
  return out;
}

const beside = (line: readonly PlanPoint[], by: number): PlanPoint[] =>
  line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const length = between(a, b) || 1;
    return [p[0] + ((b[1] - a[1]) / length) * by, p[1] - ((b[0] - a[0]) / length) * by];
  });

/** Where the yard tractor's drive wheels go in a whole round, each way drawn once. */
function tractorTracks(): PlanPoint[][] {
  const tracks: PlanPoint[][] = [];
  const pose = createShuntPose();
  for (const side of [-WHEEL_AT, WHEEL_AT]) {
    const laid: PlanPoint[] = [];
    let line: PlanPoint[] = [];
    const flush = () => {
      if (line.length > 3) {
        tracks.push(line);
        laid.push(...line);
      }
      line = [];
    };
    for (let t = 0; t < shuntRoundSeconds(); t += 0.2) {
      shuntPose(t, pose);
      const at: PlanPoint = [
        pose.x + Math.cos(pose.yaw) * side + DROP_YARD.x,
        pose.z - Math.sin(pose.yaw) * side + DROP_YARD.z,
      ];
      const last = line[line.length - 1];
      if (last && between(last, at) < 0.9) continue;
      const trodden = laid.some((p) => between(p, at) < 0.5);
      // Where it stops and backs off again, the line would fold over on itself.
      const before = line[line.length - 2];
      const folds =
        before &&
        (last[0] - before[0]) * (at[0] - last[0]) + (last[1] - before[1]) * (at[1] - last[1]) < 0;
      if (at[1] < HARDSTANDING.minZ + 0.3 || trodden || folds || (last && between(last, at) > 2))
        flush();
      if (at[1] >= HARDSTANDING.minZ + 0.3 && !trodden) line.push(at);
    }
    flush();
  }
  return tracks;
}

/** The lorry's trailer wheels, thinned to a step the turning circle still reads round at. */
function lorryTracks(): PlanPoint[][] {
  const trailer = TRUCK_WHEEL_LINES.filter((line) => line.isTrailer);
  const middle = trailer[Math.floor(trailer.length / 2)].axleZ;
  const ids = trailer.filter((line) => line.axleZ === middle).map((line) => line.id);
  return buildYardWearLayout('shipping')
    .tracks.filter((track) => ids.some((id) => track.id.startsWith(`${id}:`)))
    .map(({ samples }) =>
      samples.filter((_, i) => i % 3 === 0).map(({ x, z }): PlanPoint => [x, z])
    );
}

/** Cut a strip wherever it would leave the tarmac. */
function onTarmac(strip: WearStrip, withShunt: boolean): WearStrip[] {
  const kept: WearStrip[] = [];
  let points: PlanPoint[] = [];
  const flush = () => {
    if (points.length > 1) {
      const { every = 1 } = strip;
      const last = points.length - 1;
      kept.push({ ...strip, points: points.filter((_, i) => i % every === 0 || i === last) });
    }
    points = [];
  };
  for (const p of strip.points) {
    if (shippingLaneDistance(p[0], p[1], withShunt) < -strip.width / 2 - 0.03) points.push(p);
    else flush();
  }
  flush();
  return kept;
}

/** Everything worn into one yard's tarmac, in the shipping yard's frame. */
export function yardLaneWear(side: 'shipping' | 'receiving'): WearStrip[] {
  const withShunt = side === 'shipping';
  const strips: WearStrip[] = [];
  const track = (points: PlanPoint[], strength: number) =>
    strips.push({
      points,
      width: 0.6,
      soft: 0.16,
      tone: TONE.worn,
      strength,
      broken: 0.45,
      tapered: true,
    });
  if (withShunt) {
    const { minX, maxX, minZ, maxZ } = HARDSTANDING;
    const line = (a: PlanPoint, b: PlanPoint) => walked([a, b], 1.2);
    for (let i = 0; minX + i * PASS < maxX; i += 1) {
      const x = minX + i * PASS;
      // Each pass came off a different load; the join between two is a dark hair.
      strips.push({
        points: line([x + PASS / 2, minZ], [x + PASS / 2, maxZ]),
        width: PASS - 0.04,
        soft: 0.03,
        tone: i % 2 ? TONE.paler : TONE.darker,
        strength: 0.05 + 0.07 * treeSeed([i, 0, 3], 7),
        broken: 0.15,
        every: 4,
        tapered: true,
      });
      if (i > 0)
        strips.push({
          points: line([x, minZ], [x, maxZ]),
          width: 0.09,
          soft: 0.035,
          tone: TONE.bitumen,
          strength: 0.6,
          broken: 0.6,
          every: 3,
        });
    }
    // Two trenches: across the single track, and across the hardstanding.
    for (const [a, b, width] of [
      [[-37, 75.4], [-36.4, 78.7], 0.9],
      [[-87.2, 64.6], [-61.2, 62.8], 0.75],
    ] as const) {
      const points = walked([a, b], 0.6);
      strips.push({
        points,
        width,
        soft: 0.02,
        tone: TONE.darker,
        strength: 0.5,
        broken: 0.1,
        every: 5,
      });
      for (const edge of [-0.5, 0.5])
        strips.push({
          points: beside(points, edge * width),
          width: 0.11,
          soft: 0.04,
          tone: TONE.bitumen,
          strength: 0.75,
          broken: 0.35,
          every: 3,
        });
    }
    if (artOn('finPaving')) strips.push(...dropYardWear());
    const middle = walked(TRACK, 1.6);
    for (const wheel of [-WHEEL_AT, WHEEL_AT]) track(beside(middle, wheel), 0.13);
    for (const points of tractorTracks()) track(points, 0.13);
    for (const run of WASH_RUNS) {
      const line = walked(run, 1.2);
      for (const wheel of [-WHEEL_AT, WHEEL_AT]) track(beside(line, wheel), 0.15);
    }
  }
  for (const points of lorryTracks()) track(points, 0.12);
  const crossing = !withShunt && artOn('endYard');
  if (crossing)
    for (const points of riverCrossingBars())
      strips.push({
        points,
        width: RIVER_CROSSING.bar,
        soft: 0.03,
        tone: LANE_DASH_TONE,
        strength: 0.92,
        broken: 0.45,
      });
  if (artOn('finPaving'))
    for (const points of yardLaneDashes().filter((dash) => !crossing || clearOfCrossing(dash)))
      strips.push({
        points,
        width: LANE_DASH.width,
        soft: 0.03,
        tone: LANE_DASH_TONE,
        strength: 0.92,
        broken: 0.7,
      });
  return strips.flatMap((strip) => onTarmac(strip, withShunt));
}

/** Both yards' wear as one geometry, tone and strength in an RGBA colour. */
export function buildYardLaneWearGeometry(): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const laid: [turn: 1 | -1, strips: WearStrip[]][] = [
    [1, yardLaneWear('shipping')],
    [-1, yardLaneWear('receiving')],
  ];
  // endGround: and what use has done to the poured concrete between and round the lanes.
  if (artOn('endGround')) laid.push([1, yardSlabWear()]);
  for (const [turn, strips] of laid) {
    strips.forEach(({ points, width, soft, tone, strength, broken, tapered }, s) => {
      const rails = [-width / 2, -width / 2 + soft, width / 2 - soft, width / 2].map((by) =>
        beside(points, by)
      );
      const base = position.length / 3;
      const [red, green, blue] = typeof tone === 'number' ? [tone, tone, tone * 1.01] : tone;
      points.forEach((_, i) => {
        const end = tapered ? Math.min(1, Math.min(i, points.length - 1 - i) / 2) : 1;
        const here = strength * end * (1 - broken * treeSeed([s, 0, i], 11));
        rails.forEach((rail, r) => {
          position.push(rail[i][0] * turn, 0, rail[i][1] * turn);
          color.push(red, green, blue, r === 0 || r === 3 ? 0 : here);
        });
        if (i === 0) return;
        const o = base + (i - 1) * 4;
        // Up either way round: a half turn about the vertical keeps the winding.
        for (let r = 0; r < 3; r += 1) {
          const [a, b, c, d] = [o + r, o + r + 1, o + r + 4, o + r + 5];
          index.push(a, c, b, b, c, d);
        }
      });
    });
  }
  const geometry = new THREE.BufferGeometry();
  const normal = new Float32Array(position.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}
