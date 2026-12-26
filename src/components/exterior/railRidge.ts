/**
 * endHills: draws and plants the hillside the railway goes into (`constants/railRidge.ts`
 * has its shape). The earth goes into the tunnel hill's own mesh, as the foot of the hill
 * did, and the trees are the ones that stood on the old heap, set out again in loose
 * groups over the whole ridge: no draw more.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  fromPortal,
  inRidgeBox,
  NO_RIDGE,
  RAIL_RIDGE,
  RAIL_RIDGE_ON,
  railRidgeAt,
  railRidgeHeight,
} from '../../constants/railRidge';
import { RAILWAY_PORTALS } from '../../constants/railwayLayout';
import { hash, noise, smooth } from '../environment/hillMaps';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { lawnRatio, surfaceOf, type Surface } from './earthFoot';
import type { TreeInstance } from '../scenery/InstancedFoliage';
import type { StandTree } from '../scenery/valleyTrees/placing';
import type { TreeKind } from '../scenery/valleyTrees/treeKinds';

const lerp = THREE.MathUtils.lerp;

/** Lines of the grid: close by the arch, wide apart at the ends. */
function lines(from: number, to: number, fine: readonly [number, number], step: number): number[] {
  const out: number[] = [];
  for (let v = fine[0]; v <= fine[1] + 1e-6; v += step) out.push(v);
  for (let v = fine[0], s = step; v > from; ) out.unshift((v = Math.max(from, v - (s = Math.min(6.5, s * 1.16))))); // prettier-ignore
  for (let v = fine[1], s = step; v < to; ) out.push((v = Math.min(to, v + (s = Math.min(6.5, s * 1.16))))); // prettier-ignore
  return out;
}

/** The hillside's rough grass, as a share of the lawn it rises from. */
const ROUGH = [0.95, 0.89, 0.82] as const;
/** What a slope that looks away from the noon sun needs to be read as the same grass. */
const SUNLESS = [1.24, 1.38, 1.3] as const;
/** Tints over the earth's grass picture, whose mean is (0.12, 0.15, 0.045). */
const BRAMBLE = [0.42, 0.52, 0.34] as const;
const SOIL = [1.45, 0.86, 1.55] as const;
/** The grey of the stones round the lake; at half of it the shaded blocks were black. */
const ROCK = [2.7, 1.95, 4.7] as const;

/** Where the rock shows: across, out, size, in a portal's frame. Laid by hand beside the arch. */
const LEDGES: readonly (readonly [number, number, number])[] = [
  [-14.6, 1.6, 1.5],
  [-17.2, 4.4, 1.9],
  [-16.8, -1.8, 2.2],
  [-20.5, 1.4, 1.5],
  [-13.2, -4.2, 1.7],
  [15.4, 2.8, 1.8],
  [18.6, 0.4, 2.3],
  [14.2, -3, 1.8],
  [22, 5.2, 1.6],
  [19.8, -4.6, 2],
  [27.5, 3, 1.5],
  [-29, 5.2, 1.7],
  [-33.5, 1.8, 1.4],
  [38, -4, 1.6],
];

/** One broken ledge: a six-sided slab, tipped into the slope, its foot buried, its edge broken. */
function ledge(x: number, y: number, z: number, size: number, seed: number) {
  const position: number[] = [],
    colour: number[] = [],
    uv: number[] = [];
  const roll = (n: number) => hash(seed, n, 131);
  const turn = roll(1) * Math.PI;
  const long = size * (0.95 + 0.7 * roll(2)),
    deep = size * (0.5 + 0.35 * roll(3)),
    high = size * (0.16 + 0.26 * roll(4));
  const ring = (k: number, level: number, shrink: number): [number, number, number] => {
    const a = (k / 6) * Math.PI * 2 + (roll(10 + k) - 0.5) * 0.95;
    const px = Math.cos(a) * long * shrink,
      pz = Math.sin(a) * deep * shrink;
    return [
      x + px * Math.cos(turn) + pz * Math.sin(turn),
      y + level + (level > 0 ? (roll(20 + k) - 0.5) * 0.42 * size + px * 0.12 : 0),
      z - px * Math.sin(turn) + pz * Math.cos(turn),
    ];
  };
  const face = (a: number[], b: number[], c: number[], light: number) => {
    for (const p of [a, b, c]) {
      position.push(p[0], p[1], p[2]);
      const damp = light * (0.72 + 0.28 * smooth(p[1] - y, -0.2, high));
      colour.push(ROCK[0] * damp, ROCK[1] * damp, ROCK[2] * damp);
      uv.push(p[0] * 0.8 + p[1] * 0.5, -p[2] * 0.8 + p[1] * 0.6);
    }
  };
  const top: [number, number, number] = [x, y + high * 1.12, z];
  // Here a corner has gone, there it stands: the shoulder wanders between foot and crown.
  const shoulder = (k: number): [number, number, number] => {
    const foot = ring(k, -size * 0.9, 1.12),
      crown = ring(k, high, 0.74);
    const up = 0.68 + 0.2 * roll(60 + k),
      out = 0.15 + 0.45 * roll(70 + k);
    return [
      lerp(foot[0], crown[0], out),
      lerp(foot[1], crown[1], up),
      lerp(foot[2], crown[2], out),
    ];
  };
  for (let k = 0; k < 6; k++) {
    const [a0, b0] = [ring(k, -size * 0.9, 1.12), ring((k + 1) % 6, -size * 0.9, 1.12)];
    const [a1, b1] = [ring(k, high, 0.74), ring((k + 1) % 6, high, 0.74)];
    const light = 0.78 + 0.3 * roll(40 + k);
    const am = shoulder(k),
      bm = shoulder((k + 1) % 6);
    face(a0, am, b0, light * 0.86);
    face(b0, am, bm, light * 0.94);
    face(am, a1, bm, light * 1.04);
    face(bm, a1, b1, light);
    face(a1, top, b1, 1.05 + 0.1 * roll(50 + k));
  }
  return { position, colour, uv };
}

const green = [0, 0, 0];
/** The hillside's own paint at a place in the portal's frame, `h` metres up it. */
function paint(index: number, px: number, pz: number, h: number, colour: number[]) {
  // Over the bore the lawn's map has the line's bare bed: the grass beside it is taken.
  const aside = 14 * (1 - smooth(Math.abs(px), 5, 13)) * smooth(-pz, 0, 6);
  lawnRatio(...fromPortal(index, px + aside, pz), green);
  const patch = noise(px / 7.5 + 3, pz / 7.5, 134),
    fine = noise(px / 2.6, pz / 2.6 + 9, 135);
  const rough = smooth(h, 0.6, 5) * (0.55 + 0.45 * noise(px / 19, pz / 19, 136));
  const bramble = smooth(patch, 0.6, 0.78) * smooth(h, 0.8, 2.2);
  // Bare where it is steep and where it slips, most of all beside the arch.
  const byArch = 1 - smooth(Math.hypot(px, pz * 1.4), 14, 34);
  const slope = Math.abs(railRidgeHeight(index, px + 1, pz) - railRidgeHeight(index, px - 1, pz)) / 2; // prettier-ignore
  const slip = smooth(fine * 0.55 + slope * 0.38 + byArch * 0.34, 0.62, 0.98) * smooth(h, 0.4, 1.6) * smooth(byArch + slope, 0.12, 0.45); // prettier-ignore
  const light = 0.84 + 0.32 * fine;
  for (let k = 0; k < 3; k++) {
    let c = green[k] * lerp(1, ROUGH[k] * SUNLESS[k], smooth(h, 0.1, 1.4)) * lerp(1, 0.93, rough);
    c = lerp(c, BRAMBLE[k], bramble * 0.85);
    c = lerp(c, SOIL[k], slip * 0.8);
    colour.push(c * lerp(1, light, smooth(h, 0.4, 3)));
  }
}

const _normal = new THREE.Vector3(),
  _lean = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0);
/** A hem takes the lawn's light, and standing grass takes some of the sky's anywhere. */
function tipToSky(g: THREE.BufferGeometry, over: (i: number) => number, used?: Set<number>) {
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) {
    if (used && !used.has(i)) continue;
    _normal
      .fromBufferAttribute(n, i)
      .lerp(UP, lerp(0.85, 0.22, smooth(over(i), 0, 2.4)))
      .normalize();
    n.setXYZ(i, _normal.x, _normal.y, _normal.z);
  }
}

/**
 * The ridge's height with the old heap's flank run into it. The two crossed in a sharp crease,
 * a dark cone set down in front of a bank; now the one eases into the other. Close behind the
 * arch and its wing walls the heap stays as it is, dug to fit them; its back is all ridge.
 */
function withHeap(x: number, z: number, h: number, heap?: Surface): number {
  if (!heap) return h;
  const share = smooth(Math.abs(x), 11, 15) * (1 - smooth(-z, 11, 17));
  const m = share > 0 ? heap(x, z) : -1;
  if (!(m > -0.6)) return h;
  const k = 4.5 * smooth(Math.min(h, m), 0.4, 4) + 0.01;
  const t = Math.min(1, Math.max(0, 0.5 + (h - m) / (2 * k)));
  return lerp(h, lerp(m, h, t) + k * t * (1 - t) + 0.2 * smooth(m, 0.4, 2), share);
}

/**
 * The ridge and its rock as one geometry in the portal's frame: position, normal, colour, uv.
 * Given the old `heap`, it takes that one's flanks into its own slope.
 */
export function createRailRidge(index: number, heap?: Surface): THREE.BufferGeometry {
  const { half, front, back } = RAIL_RIDGE;
  const y0 = RAILWAY_PORTALS[index].position[1];
  const xs = lines(-half, half, [-30, 30], 2.5);
  const zs = lines(back, front, [-15, 14], 2.4);
  const across = xs.length;
  const position: number[] = [],
    colour: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const over: number[] = [];
  for (const z of zs)
    for (const x of xs) {
      // The lines of the grid stray, so no slope is ruled.
      const edge = Math.abs(x) >= half || z <= back || z >= front;
      const px = edge ? x : x + (noise(x * 0.31, z * 0.31, 132) - 0.5) * 1.3,
        pz = edge ? z : z + (noise(x * 0.31, z * 0.31, 133) - 0.5) * 1.3;
      const h = withHeap(px, pz, railRidgeHeight(index, px, pz), heap);
      const [wx, wz] = fromPortal(index, px, pz);
      const ground = sampleSceneryGroundHeight(wx, wz, 256) - y0;
      const y = Math.max(NO_RIDGE, ground < 0.05 ? h + ground : h);
      over.push(y - ground);
      position.push(px, y, pz);
      paint(index, px, pz, h, colour);
      uv.push(px, -pz);
    }
  const shows = (i: number) => over[i] > -0.45;
  // Nothing hangs into the bore: the slope over the arch covers what is left out.
  const inBore = (i: number) =>
    Math.abs(position[i * 3]) < 9 && position[i * 3 + 1] < 8.9 && position[i * 3 + 2] > -48;
  const face = (a: number, b: number, c: number) => {
    if (!(shows(a) || shows(b) || shows(c))) return;
    if (inBore(a) || inBore(b) || inBore(c)) return;
    indices.push(a, b, c);
  };
  for (let j = 0; j + 1 < zs.length; j++)
    for (let i = 0; i + 1 < across; i++) {
      const a = j * across + i,
        b = a + across;
      // Split along the flatter way, or a bank shows a row of teeth.
      const h = (n: number) => position[n * 3 + 1];
      if (Math.abs(h(a) - h(b + 1)) < Math.abs(h(b) - h(a + 1))) {
        face(a, b, b + 1);
        face(a, b + 1, a + 1);
      } else {
        face(a, b, a + 1);
        face(a + 1, b, b + 1);
      }
    }
  const slope = pack(position, colour, uv, indices);
  slope.computeVertexNormals();
  tipToSky(slope, (i) => over[i], new Set(indices));
  const bare = trim(slope);
  const rock = LEDGES.map(([x, z, size], k) => {
    const h = withHeap(x, z, railRidgeHeight(index, x, z), heap);
    return ledge(x, h, z, size, k + index * 40);
  });
  const stones = pack(
    rock.flatMap((r) => r.position),
    rock.flatMap((r) => r.colour),
    rock.flatMap((r) => r.uv)
  );
  stones.computeVertexNormals();
  // Weathered stone takes the sky too: a face turned from the sun is grey, not black.
  tipToSky(stones, () => 1.8);
  const whole = mergeGeometries([bare, stones]);
  bare.dispose();
  stones.dispose();
  if (!whole) throw new Error('Could not lay the railway ridge');
  return whole;
}

function pack(position: number[], colour: number[], uv: number[], index?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index ?? Array.from({ length: position.length / 3 }, (_, i) => i));
  return g;
}

/** Without the corners no triangle uses. */
function trim(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = g.getIndex()!;
  const to = new Map<number, number>();
  const out = Array.from(index.array, (i) => {
    let k = to.get(i);
    if (k === undefined) to.set(i, (k = to.size));
    return k;
  });
  const kept = [...to.keys()];
  const next = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'uv']) {
    const from = g.getAttribute(name);
    const size = from.itemSize;
    const values = new Float32Array(kept.length * size);
    kept.forEach((i, k) => {
      for (let c = 0; c < size; c++) values[k * size + c] = from.getComponent(i, c);
    });
    next.setAttribute(name, new THREE.BufferAttribute(values, size));
  }
  next.setIndex(out);
  g.dispose();
  return next;
}

/** What still shows of the old heap, close behind the arch and its wings, in the ridge's paint. */
function withoutBuried(
  hill: THREE.BufferGeometry,
  index: number,
  flank: Surface
): THREE.BufferGeometry {
  const p = hill.getAttribute('position');
  const under = Array.from({ length: p.count }, (_, i) => {
    const x = p.getX(i),
      z = p.getZ(i);
    if (z > -13 && Math.abs(x) < 12) return false;
    // Behind the arch the hillside is all ridge; the heap's bare back stood out of it.
    if (z < -17) return true;
    // Where the two take over from each other both are laid, or the wide grid leaves a slit.
    const spare = Math.abs(x) < 14.5 ? 0.6 : 0.02;
    return p.getY(i) < withHeap(x, z, railRidgeHeight(index, x, z), flank) - spare;
  });
  const kept: number[] = [];
  const all = hill.getIndex()!.array;
  for (let t = 0; t < all.length; t += 3)
    if (!(under[all[t]] && under[all[t + 1]] && under[all[t + 2]]))
      kept.push(all[t], all[t + 1], all[t + 2]);
  const open = hill.clone();
  open.setIndex(kept);
  const shown = trim(open);
  const at = shown.getAttribute('position');
  const colour: number[] = [];
  for (let i = 0; i < at.count; i++)
    paint(index, at.getX(i), at.getZ(i), Math.max(0, at.getY(i)), colour);
  shown.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  tipToSky(shown, (i) => at.getY(i));
  return shown;
}

/** The tunnel hill with the ridge laid over it, in the hill's own mesh. */
export function joinRailRidge(hill: THREE.BufferGeometry, index: number): THREE.BufferGeometry {
  const flank = surfaceOf(hill);
  const ridge = createRailRidge(index, flank);
  const heap = withoutBuried(hill, index, flank);
  const joined = mergeGeometries([heap, ridge]);
  heap.dispose();
  ridge.dispose();
  if (!joined) throw new Error('Could not join the railway ridge to its hill');
  joined.name = 'railway-ridge';
  joined.computeBoundingBox();
  joined.computeBoundingSphere();
  return joined;
}

/** Loose groups: middle across and out, reach, how many. The slope over the arch stays open. */
const GROUPS: readonly (readonly [number, number, number, number])[] = [
  [-29, -17, 6.2, 11],
  [-41, -30, 5, 7],
  [24, -23, 5.6, 9],
  [57, -26, 7.4, 13],
  [-70, -28, 7, 11],
  [-3, -24, 5.2, 8],
  [-14, -46, 6, 6],
  [36, -50, 7.6, 10],
  [-35, -58, 8, 9],
  [86, -33, 5.4, 6],
  [-97, -36, 5, 4],
];

interface Site {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 1 in the middle of its group, 0 at the edge. */
  readonly heart: number;
}

/** Places for trees on one ridge, in the portal's frame; big ones first in each group. */
function ridgeSites(index: number): Site[] {
  const sites: Site[] = [];
  GROUPS.forEach(([gx, gz, reach, count], g) => {
    for (let n = 0, tries = 0; n < count && tries < count * 14; tries++) {
      const key = index * 5000 + g * 211 + tries;
      const a = hash(key, 1, 137) * Math.PI * 2,
        d = Math.sqrt(hash(key, 2, 137));
      const x = gx + Math.cos(a) * d * reach * 1.35,
        z = gz + Math.sin(a) * d * reach;
      const h = railRidgeHeight(index, x, z);
      if (h < 1.6 || (Math.abs(x) < 11 && z > -15)) continue;
      if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < 2.7 + 1.1 * d)) continue;
      const roots = Math.min(
        railRidgeHeight(index, x + 0.6, z),
        railRidgeHeight(index, x - 0.6, z),
        railRidgeHeight(index, x, z + 0.6),
        railRidgeHeight(index, x, z - 0.6)
      );
      sites.push({ x, y: Math.min(h, roots) - 0.1, z, heart: 1 - d });
      n++;
    }
  });
  return sites;
}

/** Scrub and single trees by the cutting, set by hand: kind and size. */
const BY_THE_CUTTING: readonly (readonly [number, number, TreeKind, number])[] = [
  [-20.4, 5.4, 'apple', 0.4],
  [24.6, 7.2, 'apple', 0.44],
  [-25.2, 8.4, 'rowan', 0.52],
  [30.5, 1.6, 'birch', 0.62],
  [-38, 3.8, 'oak', 0.6],
  [37, 6.4, 'apple', 0.5],
];

export interface RidgePlanting {
  /** The hill's own oaks, and the wood round them, in the portal's frame. */
  readonly oaks: readonly TreeInstance[];
  readonly wood: readonly StandTree[];
  /** The valley's planting on the hill, in the world. */
  readonly flora: readonly TreeInstance[];
}
const plantings: RidgePlanting[] = [];

/** Every tree on one ridge, dealt out to the three plantings that already draw them. */
export function ridgePlanting(index: number): RidgePlanting {
  if (plantings[index]) return plantings[index];
  const oaks: TreeInstance[] = [],
    wood: StandTree[] = [],
    flora: TreeInstance[] = [];
  const stand = (x: number, y: number, z: number, kind: TreeKind, size: number) =>
    wood.push({
      position: [x, y, z],
      kind,
      scale: [size, size * (0.92 + 0.16 * hash(Math.round(x * 9), Math.round(z * 9), 138)), size],
    });
  for (const [x, z, kind, size] of BY_THE_CUTTING) {
    const h = railRidgeHeight(index, x, z);
    if (h > 0.5) stand(x, h - 0.08, z, kind, size);
  }
  const kinds: readonly TreeKind[] = ['oak', 'birch', 'beech', 'oak', 'birchTall', 'rowan'];
  ridgeSites(index).forEach(({ x, y, z, heart }, n) => {
    const roll = hash(n, index, 139);
    if (n % 3 === 0 && wood.length < 34) {
      stand(x, y, z, kinds[(n / 3) % kinds.length], 0.56 + 0.3 * heart + 0.12 * roll);
    } else if (n % 6 === 1 && oaks.length < 13) {
      oaks.push({ position: [x, y, z], scale: 0.9 + 0.5 * heart, type: 'oak' });
    } else {
      const [wx, wz] = fromPortal(index, x, z);
      const pine = roll < 0.16;
      flora.push({
        position: [wx, RAILWAY_PORTALS[index].position[1] + y, wz],
        scale: pine ? 1.2 + 0.7 * roll * 5 : 1.25 + 0.95 * heart + 0.3 * roll,
        type: pine ? 'pine' : 'oak',
      });
    }
  });
  return (plantings[index] = { oaks, wood, flora });
}

/** Metres the hillside climbs for one along x and one along z, in the world. */
function climb(wx: number, wz: number): [number, number] {
  const at = (x: number, z: number) => Math.max(0, railRidgeAt(x, z) ?? 0);
  return [(at(wx + 0.6, wz) - at(wx - 0.6, wz)) / 1.2, (at(wx, wz + 0.6) - at(wx, wz - 0.6)) / 1.2];
}

/**
 * How a clump of the valley's grass at a world place takes the hillside: 1 beside it, 0 where
 * none grows (a face near 45 degrees, a rock, before or over the mouth), and on the slope the
 * share of the light it keeps. A card is lit as level ground is, so on a bank turned from the
 * sun it stood four times as bright as the grass round it.
 */
export function ridgeGrass(wx: number, wz: number): number {
  if (!RAIL_RIDGE_ON) return 1;
  for (let index = 0; index < RAILWAY_PORTALS.length; index++) {
    const at = inRidgeBox(index, wx, wz);
    if (!at) continue;
    const [x, z] = at;
    const h = railRidgeHeight(index, x, z);
    if (Math.abs(x) < 9 && z > -48 && z < 1.6 && h < 10.5) return 0;
    if (h < 0.25) continue;
    if (LEDGES.some(([lx, lz, size]) => Math.hypot(x - lx, z - lz) < size * 1.35)) return 0;
    const [dx, dz] = climb(wx, wz);
    if (Math.hypot(dx, dz) > 0.95) return 0;
    const sun = Math.max(0, (0.77 - dz * 0.64) / Math.hypot(dx, 1, dz) / 0.77);
    return lerp(1, 0.24 + 0.4 * Math.min(1, sun), smooth(h, 0.25, 1.4));
  }
  return 1;
}

/** Leans a clump out from the hillside, most of the way to the ground's normal; false beside it. */
export function leanOnRidge(wx: number, wz: number, turn: THREE.Quaternion): boolean {
  const h = railRidgeAt(wx, wz);
  if (h === null || h < 0.4) return false;
  const [dx, dz] = climb(wx, wz);
  _normal.set(-dx * 0.8, 1, -dz * 0.8).normalize();
  turn.premultiply(_lean.setFromUnitVectors(UP, _normal));
  return true;
}

type Plant = (
  kind: 'wildflowers' | 'longGrass' | 'fern',
  x: number,
  z: number,
  seed: number,
  water?: boolean,
  heightScale?: number
) => void;
/** Long grass, fern and flowers on the banks a passenger sees, planted with the valley's own. */
export function ridgeTufts(plant: Plant) {
  if (!RAIL_RIDGE_ON) return;
  RAILWAY_PORTALS.forEach((_, index) => {
    for (let x = -56; x < 56; x += 1.25)
      for (let z = -24; z < 24; z += 1.25) {
        const key = Math.round(x * 4) * 389 + Math.round(z * 4) + index * 99991;
        const px = x + (hash(key, 1, 141) - 0.5) * 1.5,
          pz = z + (hash(key, 2, 141) - 0.5) * 1.5;
        const h = railRidgeHeight(index, px, pz);
        if (h < 0.25 || (Math.abs(px) < 8 && h < 9.4)) continue;
        const patch = noise(px / 7.5 + 3, pz / 7.5, 134);
        // In drifts, none by itself: clump by clump over a bare slope they were spots.
        const thick = smooth(patch, 0.54, 0.72);
        if (hash(key, 3, 141) > 0.62 * thick - 0.08) continue;
        const [wx, wz] = fromPortal(index, px, pz);
        const kind = patch > 0.68 ? 'fern' : hash(key, 4, 141) < 0.12 ? 'wildflowers' : 'longGrass';
        plant(kind, wx, wz, hash(key, 5, 141), false, 0.5 + 0.55 * thick * hash(key, 6, 141));
      }
  });
}
