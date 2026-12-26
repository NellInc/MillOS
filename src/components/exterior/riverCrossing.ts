/**
 * What goes over the river's arch and what holds the north road up (finWater).
 *
 * The arch was a bare wall with a black hole in it and nothing on top, so the river came
 * out of the ground for no reason. It is a farm bridge: a lane with two wheel tracks
 * comes over the mound between two humped parapets, and from the water the parapet, its
 * piers and the string course under it say that something crosses here. Inside, the
 * stone goes on under the arch and is lost in the dark by degrees.
 *
 * The road bridge's cross-beams stuck out past their legs over open water. Each now
 * bears on a stone pier that stands in the river, with a cutwater at both ends.
 *
 * The culvert's frame: x along the wall, water toward -z, 0 at the meadow.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number, a: number, b: number) => {
  const k = clamp01((t - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The top of the headwall where it is level, and how far to either side that is. */
const WALL_TOP = 4.5,
  WALL_HALF = 12;
/** The lane: its height over the arch, where it starts to fall, and where it is a field track. */
const LANE = { top: 4.32, level: 7, end: 34, half: 1.32 } as const;
const laneMiddle = (x: number) => 2.45 + 0.021 * Math.max(0, Math.abs(x) - 9) ** 2;
const laneTop = (x: number, ground: number) =>
  lerp(LANE.top, ground + 0.05, smooth(Math.abs(x), LANE.level, LANE.end));

/**
 * The mound's own height at (x, z), kept under the lane that lies on it. `fall` is how far
 * the mound has dropped there on its way round the wall's end: the fill that carries the
 * lane drops with it, or it would stand over the water as a lip.
 */
export function underLane(x: number, z: number, y: number, ground: number, fall = 0): number {
  if (Math.abs(x) > LANE.end + 1) return y;
  const off = Math.abs(z - laneMiddle(x));
  const lane = laneTop(x, ground);
  // Its verges fall away on both sides; under it the mound is cut a hand lower.
  const over = lane - 0.14 + Math.max(0, off - 2.5) * 0.5;
  const under = lane - 0.14 - Math.max(0, off - 2.2) * 0.55 - fall;
  const fade = 1 - smooth(Math.abs(x), LANE.end - 3, LANE.end + 1);
  return lerp(y, Math.min(over, Math.max(under, y)), fade);
}

type Colour = readonly number[];
/** Crushed stone over the earth map's grass, as a ratio of it (see earthFoot's SOIL). */
const GRAVEL: Colour = [2.35, 1.42, 2.5];

/** The lane as one ribbon with its verges, in the bank's own material and colours. */
export function laneRibbon(
  ground: (x: number, z: number) => number,
  sward: (x: number, z: number) => Colour
): THREE.BufferGeometry {
  // Across: a buried skirt, the verge, a wheel track, grass between the wheels, and back.
  const across = [
    [-2.5, -0.75, 0],
    [-1.75, 0, 0.05],
    [-LANE.half, 0.03, 0.9],
    [-0.42, 0.02, 1],
    [0, 0.075, 0.42],
    [0.42, 0.02, 1],
    [LANE.half, 0.03, 0.9],
    [1.75, 0, 0.05],
    [2.5, -0.75, 0],
  ] as const;
  const steps = 40;
  const position: number[] = [],
    colour: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = lerp(-LANE.end, LANE.end, i / steps);
    const middle = laneMiddle(x);
    const lane = laneTop(x, ground(x, middle));
    const worn = 1 - smooth(Math.abs(x), LANE.end - 7, LANE.end);
    // Square across the way it bends.
    const bend = 0.042 * Math.max(0, Math.abs(x) - 9) * Math.sign(x);
    const l = Math.hypot(1, bend);
    for (const [off, rise, bare] of across) {
      const [px, pz] = [x - (off * bend) / l, middle + off / l];
      const patch = 0.5 + 0.5 * Math.sin(px * 1.9 + off * 2.3) * Math.cos(px * 0.7 - off);
      const y = lane + rise * (rise < 0 ? 1 : worn) + 0.02 * patch;
      position.push(px, y, pz);
      uv.push(px, -pz);
      const green = sward(px, pz);
      const stone = bare * worn * (0.78 + 0.22 * patch);
      for (let k = 0; k < 3; k++)
        colour.push(lerp(green[k], GRAVEL[k] * (0.86 + 0.2 * patch), stone));
    }
    if (!i) continue;
    const row = across.length;
    for (let j = 1; j < row; j++) {
      const a = (i - 1) * row + j - 1,
        b = i * row + j - 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Metres of wall to one repeat of its map, as the headwall has it. */
const MAP = 3;
/** Texture places taken from where a face stands, so courses run on from stone to stone. */
function mapByPlace(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const plain = g.index ? g.toNonIndexed() : g;
  if (plain !== g) g.dispose();
  const [p, n, uv] = ['position', 'normal', 'uv'].map((name) => plain.getAttribute(name));
  for (let i = 0; i < p.count; i++) {
    const [ax, ay] = [Math.abs(n.getX(i)), Math.abs(n.getY(i))];
    if (ay > 0.8) uv.setXY(i, p.getX(i) / MAP, p.getZ(i) / MAP);
    else if (ax > 0.7) uv.setXY(i, p.getZ(i) / MAP, p.getY(i) / MAP);
    else uv.setXY(i, p.getX(i) / MAP, p.getY(i) / MAP);
  }
  return plain;
}

/** The parapet's top at x: a hump over the crown that sweeps down to the piers. */
const parapetTop = (x: number, half: number) =>
  WALL_TOP + 0.62 + 0.52 * (0.5 + 0.5 * Math.cos((Math.PI * Math.min(Math.abs(x), half)) / half));

/** Both parapets, their coping and piers, and the string course: joins the headwall's mesh. */
export function culvertParapets(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry) => parts.push(mapByPlace(g));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    add(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  for (const [half, z, thick, foot] of [
    [WALL_HALF - 0.35, -0.5, 0.42, WALL_TOP - 0.05],
    [9.2, laneMiddle(0) + 2.15, 0.42, 3.4],
  ] as const) {
    const bays = 14;
    const wall = new THREE.Shape();
    wall.moveTo(-half, foot);
    for (let i = 0; i <= bays; i++) {
      const x = lerp(-half, half, i / bays);
      wall.lineTo(x, parapetTop(x, half));
    }
    wall.lineTo(half, foot);
    wall.closePath();
    add(
      new THREE.ExtrudeGeometry(wall, { depth: thick, steps: 1, bevelEnabled: false }).translate(
        0,
        0,
        z - thick / 2
      )
    );
    for (let i = 0; i < bays; i++) {
      const [a, b] = [lerp(-half, half, i / bays), lerp(-half, half, (i + 1) / bays)];
      const [ya, yb] = [parapetTop(a, half), parapetTop(b, half)];
      add(
        new THREE.BoxGeometry(Math.hypot(b - a, yb - ya) - 0.025, 0.17, thick + 0.16)
          .rotateZ(Math.atan2(yb - ya, b - a))
          .translate((a + b) / 2, (ya + yb) / 2 + 0.07, z)
      );
    }
    for (const side of [-1, 1]) {
      const x = side * (half + 0.3);
      const top = parapetTop(half, half) + 0.3;
      box(0.74, top - foot, thick + 0.3, x, (top + foot) / 2, z);
      box(0.9, 0.16, thick + 0.46, x, top + 0.08, z);
      add(
        new THREE.CylinderGeometry(0.05, 0.5, 0.2, 4)
          .rotateY(Math.PI / 4)
          .translate(x, top + 0.25, z)
      );
    }
  }
  // The road's own level, drawn along the face below the parapet.
  box(WALL_HALF * 2 + 0.5, 0.2, 0.32, 0, WALL_TOP - 0.06, -0.87);
  const g = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!g) throw new Error('Could not assemble the arch parapets');
  return g;
}

/** Where the dark behind the arch now stands: `createRiverCulvertGeometries` has it at 3.5. */
export const RECESS_SHIFT = 2.6;
/** The stone under the arch, losing the day as it goes in: joins the ring of voussoirs. */
export function archLining(): THREE.BufferGeometry {
  const [spring, base] = [-7, -5];
  const rows = [
    [-0.66, 9.985, 0.8],
    [0.4, 9.97, 0.5],
    [1.7, 9.9, 0.2],
    [3.4, 9.78, 0.07],
    [3.5 + RECESS_SHIFT, 9.6, 0.015],
  ] as const;
  const steps = 22;
  const p: number[] = [],
    c: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= steps; i++)
    for (const [z, r, light] of rows) {
      const low = Math.asin((base - spring) / r);
      const a = lerp(low, Math.PI - low, i / steps);
      p.push(Math.cos(a) * r, spring + Math.sin(a) * r, z);
      c.push(light, light, light);
      uv.push((a * r) / MAP, z / MAP);
    }
  const row = rows.length;
  for (let i = 0; i < steps; i++)
    for (let k = 0; k + 1 < row; k++) {
      const a = i * row + k,
        b = a + row;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const plain = g.toNonIndexed();
  g.dispose();
  return plain;
}

/** The arch's geometries with its crossing: the pinned ones stay as they are made. */
export function crossedCulvert<
  T extends Record<'face' | 'ring' | 'darkness', THREE.BufferGeometry>,
>(old: T): T {
  const join = (name: 'face' | 'ring', more: THREE.BufferGeometry) => {
    const g = mergeGeometries([old[name], more]);
    if (!g) throw new Error(`Could not join the arch's ${name}`);
    more.dispose();
    old[name].dispose();
    g.name = old[name].name;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };
  return {
    ...old,
    face: join('face', culvertParapets()),
    ring: join('ring', archLining()),
    darkness: old.darkness.translate(0, 0, RECESS_SHIFT),
  };
}

/**
 * Five stone piers under the north road's cross-beams, in the bridge's frame: x runs with
 * the river. `seat` is the top of a pier, just under the girders; `water` the river's level.
 */
export function roadBridgePiers(g: PlotGeometry, seat: number, water: number) {
  const nose = (half: number, reach: number, thick: number) => {
    const s = new THREE.Shape();
    s.moveTo(-half, -thick);
    s.lineTo(half, -thick);
    s.lineTo(half + reach, 0);
    s.lineTo(half, thick);
    s.lineTo(-half, thick);
    s.lineTo(-half - reach, 0);
    s.closePath();
    return s;
  };
  const slab = (
    z: number,
    low: number,
    high: number,
    half: number,
    reach: number,
    thick: number,
    colour: string
  ) =>
    g.add(
      new THREE.ExtrudeGeometry(nose(half, reach, thick), {
        depth: high - low,
        steps: 1,
        bevelEnabled: false,
      })
        .rotateX(-Math.PI / 2)
        .translate(0, low, z),
      colour
    );
  for (let i = 0; i < 5; i++) {
    const z = -28 + i * 14;
    slab(z, -10.8, water + 0.02, 7.75, 1.75, 0.82, '#3f4438');
    // The river's mark, then dressed stone that the beam is let into, then a course over it.
    slab(z, water + 0.02, water + 0.2, 7.7, 1.7, 0.78, '#5b6350');
    slab(z, water + 0.2, seat - 0.14, 7.66, 1.67, 0.75, i % 2 ? '#a9a291' : '#b0a998');
    slab(z, seat - 0.14, seat, 7.8, 1.8, 0.88, '#bdb6a5');
    // Over each cutwater the stone slopes back to the beam's end.
    for (const side of [-1, 1])
      g.add(
        new THREE.CylinderGeometry(0.02, 0.92, 0.35, 4)
          .scale(1.5, 1, 0.92)
          .translate(side * 8.1, seat + 0.165, z),
        '#aaa392'
      );
  }
}
