/**
 * The lighter copies of a branching tree, built from its own limbs and leaves
 * (`treeShape.ts`). Every level is one geometry with one picture
 * (`sprayPixels.ts`): the bark sits in the same sheet as the leaves, so a tree
 * is one draw.
 *
 * Leaves are gathered into the cells of a grid laid through the crown and each
 * cell with leaves in it becomes one spray, so gaps in the crown stay gaps and
 * the outline is the tree's own at every level. Level by level the grid opens
 * and the smaller limbs drop out.
 *
 * Vertex data: `normal` points out of the crown and its LENGTH carries how deep
 * the leaf sits (1 on the skin to 2 at the core; `foliageShading.ts` reads it),
 * `color` is the kind's leaf or bark colour, and `leafSeed` is a number from 0
 * to 1 per spray, or -1 on bark (`leafSeason.ts` reads it). With E17 on the upper bole
 * has the metres it draws in by when the crown is bare under that -1 (`treeSeason.ts`), and
 * `bareShift` takes a spray's corners to where the bare bough stands.
 */

import * as THREE from 'three';
import { artOn } from '../../../runtime/artSwitches';
import {
  SPRAY_CELLS,
  SPRAY_COLUMNS,
  SPRAY_ROWS,
  SPRAY_TONE,
  stream,
  type SprayCell,
} from './sprayPixels';
import type { Limb, TreeShape } from './treeShape';
import { buildLeafSway } from './treeWind';

/** endFarm: small boughs held at every angle, each with a green of its own, and a domed willow. */
const LEAFY = artOn('endFarm');

export interface LeafDress {
  /** Cells of the sheet a spray is picked from. */
  readonly cells: readonly SprayCell[];
  /** Leaf colour, sRGB: `low` under and inside the crown, `high` at its top. */
  readonly low: string;
  readonly high: string;
  readonly bark: string;
  /** Furrowed unless it says otherwise: pale and barred, or smooth. */
  readonly skin?: 'birch' | 'smooth';
  /**
   * How a spray is held: `out` faces out of the crown, `hang` falls from its
   * top edge, `up` stands on its foot.
   */
  readonly habit: 'out' | 'hang' | 'up';
}

export interface LevelRecipe {
  /** Sprays to aim for. */
  readonly sprays: number;
  /** Spray half size as a share of the grid cell it stands for. */
  readonly spread: number;
  /** Limbs kept, the bole included. */
  readonly limbs: number;
  /** Sides on the bole and on the other limbs. */
  readonly sides: readonly [number, number];
  /** Rings kept along the bole and along the other limbs. */
  readonly rings: readonly [number, number];
  /** Draw a twig out to each spray that stands clear of the limbs. */
  readonly twigs?: boolean;
}

interface Build {
  position: number[];
  normal: number[];
  uv: number[];
  color: number[];
  seed: number[];
  index: number[];
}

const cellCorner = (cell: SprayCell): readonly [number, number] => {
  const index = SPRAY_CELLS[cell];
  return [(index % SPRAY_COLUMNS) / SPRAY_COLUMNS, Math.floor(index / SPRAY_COLUMNS) / SPRAY_ROWS];
};
/** Texels stand back this far from a cell's edge, so a far mip never drinks from its neighbour. */
const INSET = 0.012;

const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _w = new THREE.Vector3();
const _skin = new THREE.Color();
const BIRCH_TWIG = new THREE.Color('#4d4039').multiplyScalar(1 / SPRAY_TONE);

/** endFarm: a birch, and a beech above all, stood on a bole like a bottle. */
const boleShare = (skin: LeafDress['skin']) =>
  skin === 'birch' ? (LEAFY ? 0.74 : 0.86) : skin === 'smooth' ? (LEAFY ? 0.62 : 0.82) : 1;

/** Rings of a limb thinned to `keep`, both ends always among them. */
function ringPicks(limb: Limb, keep: number): number[] {
  const count = limb.rings.length / 4;
  const n = Math.max(2, Math.min(keep, count));
  return Array.from({ length: n }, (_, i) => Math.round((i * (count - 1)) / (n - 1)));
}

/** Where the bole's middle is at a height, and its half breadth there. */
function boleAt({ rings }: Limb, y: number): [x: number, z: number, radius: number] {
  let i = 4;
  while (i < rings.length - 4 && rings[i + 1] < y) i += 4;
  const t = Math.min(1, Math.max(0, (y - rings[i - 3]) / (rings[i + 1] - rings[i - 3])));
  const at = (n: number) => rings[i - 4 + n] + (rings[i + n] - rings[i - 4 + n]) * t;
  return [at(0), at(2), at(3)];
}

/** A limb as a closed tube, its bark wrapped once round and mirrored up it. */
function pushLimb(
  b: Build,
  limb: Limb,
  sides: number,
  keep: number,
  tint: THREE.Color,
  skin: LeafDress['skin'],
  isBole: boolean,
  height: number,
  bole?: Limb
) {
  const { rings } = limb;
  const picks = ringPicks(limb, keep);
  const [cu, cv] = cellCorner('bark');
  const uSpan = (skin ? 0.25 : 0.5) / SPRAY_COLUMNS - INSET;
  const u0 = cu + (skin ? (skin === 'birch' ? 0.5 : 0.75) : 0) / SPRAY_COLUMNS + INSET / 2;
  const v0 = cv + INSET / 2,
    vSpan = 1 / SPRAY_ROWS - INSET;
  const base = b.position.length / 3;
  let along = 0;
  // One frame carried up the limb, so the tube never twists.
  _u.set(1, 0, 0);
  // Leaves hide a bole that runs to the crown's top as thick as a post; bare, it has to divide
  // into its boughs. A pollard's stops at its head and stays as it is.
  const boleTop = rings[rings.length - 3];
  const divides = isBole && boleTop > height * 0.5 && artOn('E17');
  const blackFoot = isBole && skin === 'birch' && artOn('finWater');
  picks.forEach((pick, r) => {
    let x = rings[pick * 4],
      z = rings[pick * 4 + 2],
      y = rings[pick * 4 + 1],
      radius = rings[pick * 4 + 3];
    const before = picks[Math.max(0, r - 1)] * 4,
      after = picks[Math.min(picks.length - 1, r + 1)] * 4;
    _t.set(
      rings[after] - rings[before],
      rings[after + 1] - rings[before + 1],
      rings[after + 2] - rings[before + 2]
    ).normalize();
    // The bole goes 0.3 m into the ground, so a slope never shows its foot.
    if (isBole && r === 0) y = -0.3;
    // A bough comes from inside the wood that bears it, or its sawn end shows.
    if (!isBole && r === 0) {
      const back = radius * 1.7;
      x -= _t.x * back;
      y -= _t.y * back;
      z -= _t.z * back;
      radius *= 0.6;
      // The bole is drawn slimmer than the one it was read from: reach as far in.
      if (LEAFY && bole) {
        const [bx, bz, own] = boleAt(bole, y);
        const gap = Math.hypot(bx - x, bz - z);
        const go = Math.min(gap, own * (1 - boleShare(skin))) / Math.max(gap, 1e-4);
        if (gap < own * 1.6) {
          x += (bx - x) * go;
          z += (bz - z) * go;
        }
      }
    }
    if (r > 0) {
      const last = picks[r - 1] * 4;
      along += Math.hypot(x - rings[last], y - rings[last + 1], z - rings[last + 2]);
    }
    if (r === picks.length - 1) radius *= 0.3;
    // Pale, even bark makes a bole look stouter than it is.
    if (isBole) radius *= boleShare(skin);
    _u.addScaledVector(_t, -_u.dot(_t));
    if (_u.lengthSq() < 1e-6) _u.set(_t.z, _t.x, _t.y).addScaledVector(_t, -_t.y);
    _u.normalize();
    _v.crossVectors(_t, _u);
    // Bark tiles every 1.6 m or so, mirrored, so a cell never shows its seam.
    const lap = (along / Math.max(1.2, radius * 9)) % 2;
    const v = v0 + (lap > 1 ? 2 - lap : lap) * vSpan;
    // The foot stands in its own shade and the bark lightens toward the sky.
    const light = 0.62 + 0.38 * Math.min(1, Math.max(0, y) / (height * 0.16));
    // Depth 0.62 under the crown keeps the light through the leaves off the bark.
    const deep = 1.67;
    // Only a birch's bole and boughs are white; its twigs are dark.
    _skin.copy(tint);
    if (skin === 'birch')
      _skin.lerp(BIRCH_TWIG, THREE.MathUtils.smoothstep(-radius, -0.05, -0.018));
    // No bole is a turned post: it is folded over its roots, and a little all the way up.
    const folded = isBole ? 0.06 + 0.13 * Math.max(0, 1 - Math.max(0, y) / (height * 0.2)) : 0;
    const turn = height * 7.3 + y * 0.35;
    const drawsIn = divides ? 0.68 * THREE.MathUtils.smoothstep(y / boleTop, 0.28, 0.85) : 0;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const fold = folded * (0.6 * Math.cos(3 * a + turn) + 0.4 * Math.cos(5 * a - turn * 1.7));
      const own = sides >= 8 ? radius * (1 + fold) : radius;
      let shade = light * (1 + 2.6 * fold);
      // An old birch is black and rough at its foot, in tongues that run up into the white.
      if (blackFoot)
        shade *= THREE.MathUtils.lerp(
          0.13,
          1,
          THREE.MathUtils.smoothstep(y - 0.16 * Math.cos(3 * a + turn), 0.12, 0.85)
        );
      _n.copy(_u).multiplyScalar(Math.cos(a)).addScaledVector(_v, Math.sin(a));
      b.position.push(x + _n.x * own, y + _n.y * own, z + _n.z * own);
      b.normal.push(_n.x * deep, _n.y * deep, _n.z * deep);
      b.uv.push(u0 + (s / sides) * uSpan, v);
      b.color.push(_skin.r * shade, _skin.g * shade, _skin.b * shade);
      b.seed.push(-1 - own * drawsIn);
    }
  });
  const row = sides + 1;
  for (let r = 0; r + 1 < picks.length; r++)
    for (let s = 0; s < sides; s++) {
      const a = base + r * row + s;
      b.index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
}

/** A three-sided twig that rises a little on its way out. */
function pushTwig(
  b: Build,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  radius: number,
  tint: THREE.Color
) {
  const [cu, cv] = cellCorner('bark');
  const base = b.position.length / 3;
  _t.set(x1 - x0, y1 - y0, z1 - z0).normalize();
  _u.set(_t.z, 0, -_t.x);
  if (_u.lengthSq() < 1e-4) _u.set(1, 0, 0);
  _u.normalize();
  _v.crossVectors(_t, _u);
  for (let end = 0; end < 2; end++)
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2;
      const r = end === 0 ? radius : radius * 0.35;
      _n.copy(_u).multiplyScalar(Math.cos(a)).addScaledVector(_v, Math.sin(a));
      b.position.push(
        (end ? x1 : x0) + _n.x * r,
        (end ? y1 : y0) + _n.y * r,
        (end ? z1 : z0) + _n.z * r
      );
      b.normal.push(_n.x * 1.67, _n.y * 1.67, _n.z * 1.67);
      b.uv.push(cu + 0.02 + s * 0.03, cv + 0.05 + end * 0.3);
      b.color.push(tint.r * 0.85, tint.g * 0.85, tint.b * 0.85);
      b.seed.push(-1);
    }
  for (let s = 0; s < 3; s++) {
    const a = base + s,
      c = base + ((s + 1) % 3);
    b.index.push(a, c, a + 3, c, c + 3, a + 3);
  }
}

interface Clump {
  x: number;
  y: number;
  z: number;
  count: number;
  /** endFarm: a length of withy knows which way it runs, down from where it is held, and its half size. */
  run?: { x: number; y: number; z: number; half: number; halfV: number; turn: number };
}

/** Leaves gathered into grid cells of `size` metres (`tall` times that upright). */
function gather(leaves: Float32Array, size: number, tall: number): Clump[] {
  const cells = new Map<number, Clump>();
  for (let i = 0; i < leaves.length; i += 4) {
    const x = leaves[i],
      y = leaves[i + 1],
      z = leaves[i + 2];
    const key =
      (Math.floor(x / size) + 512) * 1048576 +
      (Math.floor(y / (size * tall)) + 512) * 1024 +
      (Math.floor(z / size) + 512);
    const cell = cells.get(key);
    if (cell) {
      cell.x += x;
      cell.y += y;
      cell.z += z;
      cell.count++;
    } else cells.set(key, { x, y, z, count: 1 });
  }
  const clumps = [...cells.values()];
  for (const c of clumps) {
    c.x /= c.count;
    c.y /= c.count;
    c.z /= c.count;
  }
  return clumps;
}

/** The grid whose cells come closest to `target` clumps, stray leaves left out. */
export function clumpsFor(leaves: Float32Array, target: number, tall: number) {
  let low = 0.12,
    high = 4;
  let best = { clumps: [] as Clump[], size: high };
  for (let n = 0; n < 9; n++) {
    const size = Math.sqrt(low * high);
    const all = gather(leaves, size, tall);
    const mean = leaves.length / 4 / all.length;
    const clumps = all.filter((c) => c.count > mean * 0.34);
    if (Math.abs(clumps.length - target) < Math.abs(best.clumps.length - target))
      best = { clumps, size };
    if (clumps.length > target) low = size;
    else high = size;
  }
  return best;
}

/** The ring of the kept limbs nearest a point: where a twig to it would start. */
function nearestRing(limbs: readonly Limb[], x: number, y: number, z: number) {
  let best = Infinity,
    limbAt = limbs[0],
    ringAt = 0;
  for (const limb of limbs)
    for (let i = 0; i < limb.rings.length; i += 4) {
      const d =
        (limb.rings[i] - x) ** 2 + (limb.rings[i + 1] - y) ** 2 + (limb.rings[i + 2] - z) ** 2;
      if (d < best) {
        best = d;
        limbAt = limb;
        ringAt = i;
      }
    }
  return { distance: Math.sqrt(best), rings: limbAt.rings, at: ringAt };
}

/** Clumps by the cube they are in, so a neighbour is found without asking them all. */
class ClumpGrid {
  private readonly cubes = new Map<number, Clump[]>();
  private readonly side: number;
  constructor(clumps: readonly Clump[], side: number) {
    this.side = side;
    for (const c of clumps) this.add(c);
  }
  private key(i: number, j: number, k: number) {
    return (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
  }
  add(c: Clump) {
    const key = this.key(
      Math.floor(c.x / this.side),
      Math.floor(c.y / this.side),
      Math.floor(c.z / this.side)
    );
    const cube = this.cubes.get(key);
    if (cube) cube.push(c);
    else this.cubes.set(key, [c]);
  }
  /** The clump nearest a point, among those in its cube and the ones about it. */
  nearest(x: number, y: number, z: number) {
    const { side } = this;
    const i = Math.floor(x / side),
      j = Math.floor(y / side),
      k = Math.floor(z / side);
    let best: Clump | null = null,
      least = Infinity;
    for (let n = 0; n < 27; n++)
      for (const c of this.cubes.get(
        this.key(i + (n % 3) - 1, j + (Math.floor(n / 3) % 3) - 1, k + Math.floor(n / 9) - 1)
      ) ?? NONE) {
        const d = (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2;
        if (d >= least) continue;
        least = d;
        best = c;
      }
    return best;
  }
  /** How many clumps within `flat` metres on the plan and `below` to `above` in height, up to `enough`. */
  count(
    x: number,
    y: number,
    z: number,
    flat: number,
    below: number,
    above: number,
    enough: number,
    but?: Clump
  ) {
    const { side } = this;
    let found = 0;
    for (let i = Math.floor((x - flat) / side); i <= Math.floor((x + flat) / side); i++)
      for (let j = Math.floor((y - below) / side); j <= Math.floor((y + above) / side); j++)
        for (let k = Math.floor((z - flat) / side); k <= Math.floor((z + flat) / side); k++)
          for (const c of this.cubes.get(this.key(i, j, k)) ?? NONE) {
            const dx = c.x - x,
              dy = c.y - y,
              dz = c.z - z;
            if (c === but || dy < -below || dy > above || dx * dx + dz * dz > flat * flat) continue;
            if (++found >= enough) return found;
          }
    return found;
  }
}
const NONE: readonly Clump[] = [];

/**
 * Leave out clumps with nothing to hang from: a spray standing in the air on
 * its own, or a length of withy with none above it.
 */
function supported(
  clumps: Clump[],
  size: number,
  tall: number,
  limbs: readonly Limb[],
  hang: boolean
) {
  const nearLimb = (c: Clump) => nearestRing(limbs, c.x, c.y, c.z).distance < size * 1.1;
  const side = size * 1.7;
  if (hang) {
    // From the top down, each length of withy needs one above it that is held.
    const held: Clump[] = [];
    const grid = new ClumpGrid([], side);
    for (const c of [...clumps].sort((a, b) => b.y - a.y))
      if (grid.count(c.x, c.y, c.z, size * 1.05, 0, size * tall * 1.2, 1) || nearLimb(c)) {
        held.push(c);
        grid.add(c);
      }
    return held;
  }
  const grid = new ClumpGrid(clumps, side);
  return clumps.filter((c) => {
    const about = grid.count(c.x, c.y, c.z, side, side, side, 3, c);
    // endFarm: a spray at a bare twig's end needs another beside it.
    return about > 2 || (nearLimb(c) && (!LEAFY || about > 1));
  });
}

/**
 * Leaves out the few sprays that hang together with nothing: a group whose
 * sprays touch one another counts when it reaches a limb that is drawn, or when
 * it is a good part of the crown (a far tree draws no limb to reach).
 */
function joined(
  clumps: readonly Clump[],
  size: number,
  tall: number,
  limbs: readonly Limb[],
  least = Math.max(3, clumps.length * 0.05)
) {
  const reach = size * 1.2;
  // One number a cube: a crown is far less than a thousand of them across.
  const key = (c: Clump, i = 0, j = 0, k = 0) =>
    (Math.floor(c.x / reach) + i + 512) * 1048576 +
    (Math.floor(c.y / (reach * tall)) + j + 512) * 1024 +
    (Math.floor(c.z / reach) + k + 512);
  const cubes = new Map<number, Clump[]>();
  for (const c of clumps) {
    const cube = cubes.get(key(c));
    if (cube) cube.push(c);
    else cubes.set(key(c), [c]);
  }
  const seen = new Set<Clump>();
  const held = new Set<Clump>();
  for (const first of clumps) {
    if (seen.has(first)) continue;
    seen.add(first);
    const group = [first];
    for (let n = 0; n < group.length; n++) {
      const c = group[n];
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++)
            for (const other of cubes.get(key(c, i, j, k)) ?? NONE) {
              if (seen.has(other)) continue;
              if (Math.hypot(other.x - c.x, (other.y - c.y) / tall, other.z - c.z) > reach)
                continue;
              seen.add(other);
              group.push(other);
            }
    }
    if (
      group.length > least ||
      group.some((c) => nearestRing(limbs, c.x, c.y, c.z).distance < size * 0.8)
    )
      for (const c of group) held.add(c);
  }
  return clumps.filter((c) => held.has(c));
}

const falls = ({ rings }: Limb) => rings[rings.length - 3] < rings[1] - 0.25;

/** Roots lie along the ground from the bole's foot. */
const isRoot = ({ rings }: Limb) => Math.max(rings[1], rings[rings.length - 3]) < 0.5;
/** A birch's roots end up to 0.23 m above the ground: spikes round the foot, so they are left out. */
const hangsInAir = (limb: Limb) => isRoot(limb) && limb.rings[limb.rings.length - 3] > 0.04;

/** The limb as far as it has leaves about it, so no bare end stands out of the crown. */
function clothed(limb: Limb, clumps: ClumpGrid, size: number, tall: number): Limb | null {
  const { rings } = limb;
  let end = rings.length / 4;
  const reach = Math.max(0.3, size * 0.62);
  while (end > 1) {
    const i = (end - 1) * 4;
    const up = reach * tall;
    if (clumps.count(rings[i], rings[i + 1], rings[i + 2], reach, up, up, 2) > 1) break;
    end--;
  }
  if (end < 2) return null;
  return end * 4 === rings.length ? limb : { rings: rings.subarray(0, end * 4), area: limb.area };
}

/**
 * endFarm: the boughs a crown is made of, each the middle of the leaves in a good armful of it.
 * They are the same at every level, so a tree keeps its light and shade when it changes level.
 */
function boughsOf({ leaves, crown }: TreeShape) {
  const size = Math.max(0.75, Math.cbrt(crown.halfX * crown.halfY * crown.halfZ) * 0.5);
  const all = gather(leaves, size, 0.8);
  const mean = leaves.length / 4 / all.length;
  const grid = new ClumpGrid(
    all.filter((c) => c.count > mean * 0.25),
    size
  );
  return { size, of: (x: number, y: number, z: number) => grid.nearest(x, y, z) };
}

/** endFarm: a sprig on every bare length of a crown's outer shoots, so none ends as a stick. */
function leafShoots(limbs: readonly Limb[], clumps: Clump[], size: number, shape: TreeShape) {
  const { crown } = shape;
  const grid = new ClumpGrid(clumps, size);
  const added: Clump[] = [];
  const count = clumps.reduce((n, c) => n + c.count, 0) / Math.max(1, clumps.length);
  limbs.forEach(({ rings }, limb) => {
    if (limb === 0) return;
    for (let i = rings.length - 4; i >= 4; i -= 4) {
      const length = Math.hypot(
        rings[i] - rings[i - 4],
        rings[i + 1] - rings[i - 3],
        rings[i + 2] - rings[i - 2]
      );
      const steps = Math.max(1, Math.round(length / (size * 0.8)));
      for (let k = 0; k < steps; k++) {
        const t = 1 - k / steps;
        const at = (n: number) => rings[i - 4 + n] + (rings[i + n] - rings[i - 4 + n]) * t;
        const x = at(0),
          y = at(1),
          z = at(2);
        if (at(3) > 0.045 || y < crown.y - crown.halfY * 0.75) return;
        if (grid.count(x, y, z, size * 0.75, size * 0.75, size * 0.75, 2) > 1) continue;
        const clump = { x, y: y + size * 0.1, z, count };
        added.push(clump);
        grid.add(clump);
      }
    }
  });
  return added;
}

/**
 * endFarm: a weeping willow's crown. Shoots arch out over a high dome and hang from it to about
 * a man's waist, each in a few lengths. The model's own leaves stood in upright columns under a
 * flat top, with the sky between two of them.
 */
function weeping({ crown, height }: TreeShape, sprays: number, rand: () => number): Clump[] {
  const reach = (crown.halfX + crown.halfZ) * 0.46;
  const cx = crown.x * 0.6,
    cz = crown.z * 0.6;
  const near = Math.min(1, sprays / 900);
  const half = 0.38 * near ** -0.62,
    halfV = 0.66 * near ** -0.3;
  /** The dome in lobes, one to a limb. */
  const dome = (r: number, a: number) =>
    height * 0.97 -
    height * 0.4 * (r / reach) ** 2 +
    (r / reach) * height * (0.07 * Math.sin(a * 3 + 0.8) + 0.06 * Math.sin(a * 5 + 2.1));
  const made: Clump[] = [];
  for (let n = 0; made.length < sprays; n++) {
    const a = n * 2.39996 + rand() * 0.5;
    // More of them at the rim, where they hang to the ground and hide the bole.
    let r = reach * (0.06 + 0.86 * Math.pow(rand(), 0.62));
    let y = dome(r, a);
    const rim = r / reach;
    const end = Math.max(
      height * (0.09 + 0.26 * rand() ** 2),
      y - height * (0.34 + 0.5 * rim + 0.12 * rand())
    );
    const flare = reach * (0.1 + 0.14 * rand());
    let out = 0;
    // A withy hangs a little aside of straight down.
    const aside = (rand() - 0.5) * 0.22;
    while (y > end + halfV * 0.5) {
      // Out over the dome at first, then down.
      const fall = Math.min(1, 0.32 + rim * 0.35 + out * 0.42);
      const dy = -Math.sin(fall * 1.5),
        dr = Math.cos(fall * 1.5);
      const step = halfV * 1.55;
      const wide = r + Math.min(flare, dr * step);
      const x0 = cx + Math.cos(a) * r,
        z0 = cz + Math.sin(a) * r;
      const b = a + aside * out * 0.25;
      const x1 = cx + Math.cos(b) * wide,
        z1 = cz + Math.sin(b) * wide,
        y1 = Math.max(end, y + dy * step);
      const length = Math.hypot(x1 - x0, y1 - y, z1 - z0);
      made.push({
        x: (x0 + x1) / 2,
        y: (y + y1) / 2,
        z: (z0 + z1) / 2,
        count: 1,
        run: {
          x: (x1 - x0) / length,
          y: (y1 - y) / length,
          z: (z1 - z0) / length,
          half: half * (0.8 + rand() * 0.4),
          halfV: length * 0.62,
          turn: a + (rand() - 0.5) * 2.4 * Math.min(1, 0.3 + out * 0.4),
        },
      });
      r = wide;
      y = y1;
      out++;
    }
  }
  return made;
}

/** How far out the crown reaches in each of 8 x 6 directions from its middle. */
function crownSkin(shape: TreeShape) {
  const { crown, leaves } = shape;
  const skin = new Float32Array(48);
  const bin = (x: number, y: number, z: number, length: number) =>
    Math.min(7, Math.floor((Math.atan2(z, x) / Math.PI / 2 + 0.5) * 8)) * 6 +
    Math.min(5, Math.floor((y / length + 1) * 3));
  const at = (x: number, y: number, z: number) => {
    const dx = (x - crown.x) / crown.halfX,
      dy = (y - crown.y) / crown.halfY,
      dz = (z - crown.z) / crown.halfZ;
    const length = Math.max(1e-4, Math.hypot(dx, dy, dz));
    return { length, index: bin(dx, dy, dz, length), dy };
  };
  for (let i = 0; i < leaves.length; i += 4) {
    const { length, index } = at(leaves[i], leaves[i + 1], leaves[i + 2]);
    skin[index] = Math.max(skin[index], length);
  }
  /** 0 on the crown's skin, toward 1 at its core and under it. */
  return (x: number, y: number, z: number) => {
    const { length, index, dy } = at(x, y, z);
    const inside = 1 - Math.min(1, length / Math.max(0.35, skin[index]));
    return Math.min(1, inside * 1.05 + Math.max(0, -dy) * 0.3);
  };
}

/**
 * A few large sprays stand at the middles of the leaves they stand for, which
 * draws a far crown lower and narrower than the tree. Let its leaves out until
 * top, foot and reach are the tree's own, so that a level can change unseen.
 */
function fitOutline(b: Build, shape: TreeShape, habit: LeafDress['habit']) {
  const { leaves, crown } = shape;
  let top = 0,
    foot = Infinity,
    reach = 0,
    madeTop = 0,
    madeFoot = Infinity,
    madeReach = 0;
  for (let i = 0; i < leaves.length; i += 4) {
    top = Math.max(top, leaves[i + 1] + leaves[i + 3] * 0.6);
    foot = Math.min(foot, leaves[i + 1] - leaves[i + 3] * 0.6);
    reach = Math.max(reach, Math.hypot(leaves[i] - crown.x, leaves[i + 2] - crown.z));
  }
  for (let i = 0; i < b.seed.length; i++) {
    if (b.seed[i] < 0) continue;
    madeTop = Math.max(madeTop, b.position[i * 3 + 1]);
    madeFoot = Math.min(madeFoot, b.position[i * 3 + 1]);
    madeReach = Math.max(
      madeReach,
      Math.hypot(b.position[i * 3] - crown.x, b.position[i * 3 + 2] - crown.z)
    );
  }
  if (madeTop <= crown.y || madeFoot >= crown.y || madeReach <= 0) return;
  const up = THREE.MathUtils.clamp((top - crown.y) / (madeTop - crown.y), 0.86, 1.35),
    // Sprays that stand on their foot already start where the withies do.
    down =
      habit === 'up'
        ? 1
        : THREE.MathUtils.clamp((crown.y - foot) / (crown.y - madeFoot), 0.7, 1.25),
    out = THREE.MathUtils.clamp(reach / madeReach, 0.86, 1.25);
  for (let i = 0; i < b.seed.length; i++) {
    if (b.seed[i] < 0) continue;
    const p = i * 3;
    b.position[p] = crown.x + (b.position[p] - crown.x) * out;
    b.position[p + 2] = crown.z + (b.position[p + 2] - crown.z) * out;
    const rise = b.position[p + 1] - crown.y;
    b.position[p + 1] = crown.y + rise * (rise > 0 ? up : down);
  }
}

/** The limb that limb `i` grows on, of those drawn; -1 where there is none. */
function grownOn(limbs: readonly Limb[], i: number): number {
  const [x, y, z, thick] = limbs[i].rings;
  let best = 0.12 + thick,
    on = -1;
  limbs.forEach(({ rings }, j) => {
    if (j === i) return;
    for (let k = 4; k < rings.length; k += 4) {
      _u.set(rings[k] - rings[k - 4], rings[k + 1] - rings[k - 3], rings[k + 2] - rings[k - 2]);
      _v.set(x - rings[k - 4], y - rings[k - 3], z - rings[k - 2]);
      const t = Math.min(1, Math.max(0, _v.dot(_u) / Math.max(1e-9, _u.lengthSq())));
      const d = _v.addScaledVector(_u, -t).length() - rings[k - 1];
      if (d >= best) continue;
      best = d;
      on = j;
    }
  });
  return on;
}

/**
 * Which limbs stand without the leaves. One whose bough this lighter tree left out would hang in
 * the air, and a stout one cut back to its leaves is a thorn, unless it carries another.
 */
function limbsInWinter(limbs: readonly Limb[]): boolean[] {
  const on = limbs.map((limb, i) => (i === 0 || isRoot(limb) ? 0 : grownOn(limbs, i)));
  const stands = limbs.map((_, i) => {
    let at = i;
    for (let hops = 0; at > 0 && hops < limbs.length; hops++) at = on[at];
    return at === 0;
  });
  const thorn = ({ rings }: Limb) => {
    const end = rings.length - 4;
    _u.set(rings[end] - rings[0], rings[end + 1] - rings[1], rings[end + 2] - rings[2]);
    return _u.length() < rings[3] * 26;
  };
  for (let cut = true; cut; ) {
    cut = false;
    limbs.forEach((limb, i) => {
      if (i === 0 || !stands[i] || isRoot(limb) || !thorn(limb)) return;
      if (on.some((from, j) => j > 0 && from === i && stands[j])) return;
      stands[i] = false;
      cut = true;
    });
  }
  return stands;
}

/** `bareShift.x` of a spray that winter does without. */
export const NOT_IN_WINTER = 1000;
/** Boughs of a bare crown lie this many deep, seen from anywhere: open to the sky, and whole. */
const BARE_DEEP = 5;
const _foot = new THREE.Vector3();
/**
 * E17: how far each corner of a spray moves when its leaves have gone. In leaf a spray hangs
 * where its leaves are and nobody sees what holds it; bare, it was a tuft in the air. So it
 * becomes a bough: its foot goes into the nearest wood and it runs out to where its leaves were.
 */
function bareBoughs(
  b: Build,
  limbs: readonly Limb[],
  { crown }: TreeShape,
  habit: LeafDress['habit'],
  drawn: readonly (readonly [from: number, to: number])[]
): Float32Array {
  const { position, seed } = b;
  const shift = new Float32Array(position.length);
  const stands = limbsInWinter(limbs);
  drawn.forEach(([from, to], i) => stands[i] || shift.fill(NOT_IN_WINTER, from, to));
  const wood = limbs.filter((limb, i) => stands[i] && !isRoot(limb));
  const boughs: { from: number; area: number }[] = [];
  let area = 0;
  for (let i = 0; i < seed.length; i++) {
    if (seed[i] < 0) continue;
    const p = i * 3;
    i += 3;
    if (habit !== 'out') {
      // Withies hang, and a pollard's poles stand, where they always did: a third of them.
      if ((seed[i] * 9.17) % 1 < 0.67) shift.fill(NOT_IN_WINTER, p, p + 12);
      continue;
    }
    const corner = (out: THREE.Vector3, k: number) => out.fromArray(position, p + k * 3);
    corner(_q, 0).add(corner(_t, 2)).multiplyScalar(0.5);
    corner(_u, 1).sub(corner(_t, 0));
    corner(_v, 3).sub(corner(_t, 0));
    const half = _v.length() / 2;
    _p.crossVectors(_u, _v).normalize();
    // Boughs climb: wood level with the leaves is further off than wood under them.
    let best = Infinity;
    for (const { rings } of wood)
      for (let k = 4; k < rings.length; k += 4)
        for (let step = 0; step < 4; step++) {
          const t = (step + ((seed[i] * 5.77) % 1)) / 4;
          const at = (n: number) => rings[k - 4 + n] + (rings[k + n] - rings[k - 4 + n]) * t;
          const x = at(0),
            y = at(1),
            z = at(2);
          const flat = Math.hypot(x - _q.x, z - _q.z);
          const d = Math.hypot(flat, y + 0.55 * flat - _q.y);
          if (d >= best) continue;
          best = d;
          _foot.set(x, y, z);
        }
    _v.copy(_q).sub(_foot);
    const length = _v.length() + half * 0.7;
    if (_v.lengthSq() < 1e-6) _v.set(0, 1, 0);
    _v.normalize();
    _p.addScaledVector(_v, -_p.dot(_v));
    if (_p.lengthSq() < 1e-4) _p.set(_v.y, -_v.x, 0);
    if (_p.lengthSq() < 1e-4) _p.set(1, 0, 0);
    _u.crossVectors(_v, _p.normalize()).normalize();
    const wide = Math.max(half * 0.8, length * 0.4);
    for (let k = 0; k < 4; k++) {
      const c = p + k * 3;
      _t.copy(_foot)
        .addScaledVector(_u, k === 0 || k === 3 ? -wide : wide)
        .addScaledVector(_v, k < 2 ? -0.02 * length : length);
      for (let axis = 0; axis < 3; axis++)
        shift[c + axis] = _t.getComponent(axis) - position[c + axis];
    }
    boughs.push({ from: p, area: 2 * wide * length });
    area += 2 * wide * length;
  }
  // Half a card's area faces any one eye.
  const keep = (BARE_DEEP * 2 * Math.PI * crown.halfY * (crown.halfX + crown.halfZ)) / 2 / area;
  for (const { from } of boughs)
    if ((seed[from / 3] * 9.17) % 1 >= keep) shift.fill(NOT_IN_WINTER, from, from + 12);
  return shift;
}

export function buildTreeLevel(
  shape: TreeShape,
  dress: LeafDress,
  recipe: LevelRecipe,
  seed: number
): THREE.BufferGeometry {
  const rand = stream(seed);
  const b: Build = { position: [], normal: [], uv: [], color: [], seed: [], index: [] };
  const bark = new THREE.Color(dress.bark).multiplyScalar(1 / SPRAY_TONE);
  const { crown } = shape;
  const hangs = dress.habit === 'hang';
  const tall = hangs ? 2 : dress.habit === 'up' ? 1.7 : 1;
  // A withy that falls is drawn by its leaves.
  const chosen = shape.limbs
    .filter((limb, i) => i === 0 || !hangs || !falls(limb))
    .slice(0, recipe.limbs);
  const boughs = LEAFY && dress.habit === 'out';
  const gathered = clumpsFor(
    shape.leaves,
    recipe.sprays * (boughs && recipe.twigs ? 1.2 : 1),
    tall
  );
  const { size } = gathered;
  const weeps = LEAFY && hangs;
  let clumps = weeps
    ? weeping(shape, recipe.sprays, rand)
    : supported(gathered.clumps, size, tall, chosen, hangs);
  const armfuls = boughs ? boughsOf(shape) : null;
  if (armfuls) {
    clumps = joined(clumps, size, tall, chosen);
    // endFarm: leaves draw together about their bough, and sky opens between one and the next.
    for (const c of clumps) {
      const armful = armfuls.of(c.x, c.y, c.z);
      if (!armful) continue;
      c.x += (armful.x - c.x) * 0.27;
      c.y += (armful.y - c.y) * 0.3;
      c.z += (armful.z - c.z) * 0.27;
    }
    // One twig that stands out over the crown with its few leaves is a scrap in the sky: they go,
    // and `clothed` cuts it back.
    if (recipe.twigs) {
      const over = crown.y + crown.halfY * 0.55;
      const about = new ClumpGrid(clumps, size * 2);
      // A hand's breadth of sprays round it, or it stands alone up there.
      const alone = (c: Clump) =>
        c.y > over && about.count(c.x, c.y, c.z, size * 3.2, size * 3.2, size * 3.2, 15, c) < 15;
      clumps = clumps.filter((c) => !alone(c));
    }
  }
  const grid = new ClumpGrid(clumps, Math.max(0.3, size));
  const kept = chosen
    .map((limb, i) => (i === 0 || isRoot(limb) ? limb : clothed(limb, grid, size, tall)))
    .filter((limb) => limb !== null)
    .filter((limb, i) => i === 0 || !hangsInAir(limb));

  // A limb cut back to its leaves may leave a spray beyond its end in the air.
  // endFarm: only a wisp or two of them, since the boughs now stand apart on purpose.
  if (!weeps) clumps = joined(clumps, size, tall, kept, boughs ? 4 : undefined);
  if (boughs && recipe.twigs) clumps.push(...leafShoots(kept, clumps, size, shape));

  const drawn: (readonly [from: number, to: number])[] = [];
  kept.forEach((limb, i) => {
    const bole = i === 0;
    const from = b.position.length;
    pushLimb(
      b,
      limb,
      recipe.sides[bole ? 0 : 1],
      recipe.rings[bole ? 0 : 1],
      bark,
      dress.skin,
      bole,
      shape.height,
      kept[0]
    );
    drawn.push([from, b.position.length]);
  });

  const mean = clumps.reduce((sum, c) => sum + c.count, 0) / Math.max(1, clumps.length);
  const depthAt = crownSkin(shape);
  const low = new THREE.Color(dress.low).multiplyScalar(1 / SPRAY_TONE),
    high = new THREE.Color(dress.high).multiplyScalar(1 / SPRAY_TONE);
  const tint = new THREE.Color();

  for (const clump of clumps) {
    const { x, y, z } = clump;
    const armful = armfuls?.of(x, y, z);
    // Out of the crown, a little upward: leaves turn to the light.
    _n.set(
      (x - crown.x) / crown.halfX,
      (y - crown.y) / crown.halfY + 0.25,
      (z - crown.z) / crown.halfZ
    );
    if (_n.lengthSq() < 1e-6) _n.set(0, 1, 0);
    _n.normalize();
    const full = Math.min(1.25, Math.max(0.72, Math.sqrt(clump.count / mean)));
    const half =
      clump.run?.half ??
      size * recipe.spread * full * (boughs ? 0.8 + rand() * 0.3 : 0.88 + rand() * 0.24);
    const leafSeed = rand();
    const mirror = rand() > 0.5;
    const cell = dress.cells[Math.floor(rand() * dress.cells.length) % dress.cells.length];
    // endFarm: the bough it grows on (a metre and a half of crown), and the spray itself.
    const bough =
      Math.sin(x * 2.1 + z * 1.3 + seed * 5) * Math.sin(y * 2.4 - x * 0.9 + seed * 3) * 0.5;
    const own = LEAFY ? 1 + 0.24 * bough + 0.12 * (((leafSeed * 7.31) % 1) - 0.5) : 1,
      hue = bough * 1.2 + (((leafSeed * 3.77) % 1) - 0.5) * 0.6;

    if (dress.habit === 'out') {
      // Half the facing is the way out of the crown and half is anywhere, so
      // the outline breaks into sprays seen at every angle.
      _t.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      _p.copy(_n).multiplyScalar(0.62).addScaledVector(_t, 0.5).normalize();
      // endFarm: boughs lie in tiers, their leaves to the sky, and no two are held alike.
      if (LEAFY) {
        _p.copy(_n).multiplyScalar(0.42).addScaledVector(_t, 0.66);
        _p.y += 0.28;
        _p.normalize();
      }
      // The spray's own axis runs outward and up along the card.
      _u.set(
        _n.x + (rand() - 0.5) * 0.9,
        _n.y + 0.35 + (rand() - 0.5) * 0.6,
        _n.z + (rand() - 0.5) * 0.9
      );
      _v.copy(_u).addScaledVector(_p, -_u.dot(_p));
      if (_v.lengthSq() < 1e-4) _v.set(_p.y, -_p.x, 0.1);
      _v.normalize();
    } else {
      // Upright cards, turned to face out or side on, leaning with the crown.
      const turn = Math.atan2(_n.z, _n.x) + (rand() - 0.5) * 2.2;
      _p.set(Math.cos(turn), 0, Math.sin(turn));
      const lean = dress.habit === 'up' ? 0.42 : 0.12;
      _v.set(_n.x * lean, 1, _n.z * lean)
        .addScaledVector(_p, -(_n.x * lean * _p.x + _n.z * lean * _p.z))
        .normalize();
      if (clump.run) {
        // Its top edge is where it is held, and its face is turned about the way it runs.
        _v.set(-clump.run.x, -clump.run.y, -clump.run.z);
        _p.set(Math.cos(clump.run.turn), 0.25, Math.sin(clump.run.turn));
        _p.addScaledVector(_v, -_p.dot(_v)).normalize();
      }
    }
    _u.crossVectors(_v, _p).normalize();
    const halfV = clump.run?.halfV ?? half * (dress.habit === 'out' ? 1 : tall * 0.86);

    const [cu, cv] = cellCorner(cell);
    const du = 1 / SPRAY_COLUMNS,
      dv = 1 / SPRAY_ROWS;
    const base = b.position.length / 3;
    for (let k = 0; k < 4; k++) {
      const su = k === 0 || k === 3 ? -1 : 1,
        sv = k < 2 ? -1 : 1;
      _q.set(x, y, z)
        .addScaledVector(_u, su * half)
        .addScaledVector(_v, sv * halfV);
      const depth = depthAt(_q.x, _q.y, _q.z);
      // Each corner's own way out, so a big card rounds with the crown.
      _t.set(
        (_q.x - crown.x) / crown.halfX,
        (_q.y - crown.y) / crown.halfY + 0.2,
        (_q.z - crown.z) / crown.halfZ
      );
      if (_t.lengthSq() < 1e-6) _t.set(0, 1, 0);
      _t.normalize();
      if (armfuls) {
        // Each bough is round to the light: bright on top, dark where it hangs over the next.
        if (armful) {
          _w.set(_q.x - armful.x, _q.y - armful.y, _q.z - armful.z).divideScalar(armfuls.size);
          _w.y += 0.12;
          _t.multiplyScalar(0.5).addScaledVector(_w, 0.95);
        }
        _t.addScaledVector(_p.dot(_n) < 0 ? _p.negate() : _p, 0.18);
      } else _t.multiplyScalar(0.72).addScaledVector(_p.dot(_n) < 0 ? _p.negate() : _p, 0.28);
      _t.normalize().multiplyScalar(1 + depth);
      b.position.push(_q.x, _q.y, _q.z);
      b.normal.push(_t.x, _t.y, _t.z);
      const s = mirror ? -su : su;
      b.uv.push(
        cu + INSET / 2 + (s * 0.5 + 0.5) * (du - INSET),
        cv + INSET / 2 + (sv * 0.5 + 0.5) * (dv - INSET)
      );
      const rise = Math.min(1, Math.max(0, (_q.y - crown.y) / crown.halfY / 2 + 0.5));
      const lift = rise * 0.75 + 0.25 * leafSeed - depth * 0.3;
      tint.copy(low).lerp(high, Math.min(1, Math.max(0, lift)));
      if (LEAFY) {
        // Each bough has a green of its own, and light that has come through many leaves
        // is yellow-green: the inside of a crown is deep green, never black.
        tint.r *= own * (1.02 + 0.2 * hue) * (1 + 0.62 * depth);
        tint.g *= own * (1 + 0.72 * depth);
        tint.b *= own * (0.94 - 0.22 * hue) * (1 + 0.2 * depth);
      }
      b.color.push(tint.r, tint.g, tint.b);
      b.seed.push(leafSeed);
    }
    b.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    if (recipe.twigs && dress.habit === 'out') {
      const from = nearestRing(kept, x, y, z);
      if (from.distance > size * 2.6 && from.distance < size * (LEAFY ? 5 : 9)) {
        const r = from.rings;
        pushTwig(
          b,
          r[from.at],
          r[from.at + 1],
          r[from.at + 2],
          x,
          y,
          z,
          Math.min(0.02, r[from.at + 3]),
          dress.skin === 'birch' ? BIRCH_TWIG : bark
        );
      }
    }
  }

  if (!weeps) fitOutline(b, shape, dress.habit);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(b.color, 3));
  geometry.setAttribute('leafSeed', new THREE.Float32BufferAttribute(b.seed, 1));
  if (artOn('E17'))
    geometry.setAttribute(
      'bareShift',
      new THREE.BufferAttribute(bareBoughs(b, kept, shape, dress.habit, drawn), 3)
    );
  if (artOn('E6'))
    geometry.setAttribute(
      'leafSway',
      new THREE.BufferAttribute(buildLeafSway(b.position, b.seed, shape, dress), 3)
    );
  geometry.setIndex(b.index);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
