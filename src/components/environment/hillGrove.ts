/**
 * endHills: every leaf on the near hills in one mesh.
 *
 * The hills' trees were one crown of 20 cards, instanced 545 times: a ball on a stick,
 * the same ball everywhere. Here each tree is grown by itself, as an oak, an ash, a lime,
 * a field maple or a thorn, with a mass missing or a limb pushed out, its crown coming
 * down low over a short bole; there is undergrowth at the feet of the copses, and the
 * hedges stand between the fields (`hillHedges.ts`). It is one mesh in place of one
 * instanced mesh, so one draw, and a card is drawn once and not in two windings, so
 * fewer triangles.
 *
 * EVERY VERTEX KNOWS ITS PLANT. The wind, the crown's shade and the seasons all ask an
 * instance's matrix where a plant stands and how big it is (`WindDriver`,
 * `foliageShading`, `seasonShade`). The attribute `aHillRoot` answers for it: root and
 * scale, negative for a hedge. The program makes the matrix out of it and reads each
 * position back in the plant's own size, so all three work as they are written.
 */
import * as THREE from 'three';
import { crownClumps, createLeafCloud, type CrownClump } from '../scenery/leafCloud';
import { hash, noise } from './hillMaps';
import type { HedgeRun } from './hillHedges';

type GroundAt = (x: number, z: number) => number;

/** What grows. The numbers are in the crown's own size: root at 0, about 2 across to a side. */
export const GROVE_FORMS = ['oak', 'ash', 'lime', 'maple', 'thorn', 'bush'] as const;
export type GroveForm = (typeof GROVE_FORMS)[number];
interface Form {
  readonly radius: number;
  /** Half the crown's height, and its middle above the root. */
  readonly height: number;
  readonly centre: number;
  readonly masses: number;
  readonly spread: number;
  readonly top: number;
  readonly ring: readonly [number, number];
  readonly lowest: number;
  readonly squash: number;
  /** Tint of its leaf over the shared sheet. */
  readonly tint: readonly [number, number, number];
}
const FORMS: Record<GroveForm, Form> = {
  oak: { radius: 2.2, height: 1.6, centre: 2.75, masses: 10, spread: 0.64, top: 0.42, ring: [0.44, 0.4], lowest: -0.66, squash: 0.8, tint: [0.94, 0.98, 0.84] }, // prettier-ignore
  ash: { radius: 1.55, height: 2.25, centre: 3.35, masses: 9, spread: 0.55, top: 0.42, ring: [0.46, 0.44], lowest: -0.68, squash: 1.15, tint: [1.06, 1.08, 0.86] }, // prettier-ignore
  lime: { radius: 1.75, height: 2.2, centre: 2.8, masses: 10, spread: 0.52, top: 0.46, ring: [0.46, 0.52], lowest: -0.78, squash: 1.05, tint: [0.98, 1.06, 0.82] }, // prettier-ignore
  maple: { radius: 1.8, height: 1.45, centre: 2.05, masses: 7, spread: 0.52, top: 0.5, ring: [0.5, 0.46], lowest: -0.6, squash: 0.85, tint: [1.12, 1.06, 0.78] }, // prettier-ignore
  thorn: { radius: 1.5, height: 1.15, centre: 1.5, masses: 5, spread: 0.55, top: 0.52, ring: [0.54, 0.5], lowest: -0.5, squash: 0.75, tint: [0.84, 0.9, 0.76] }, // prettier-ignore
  bush: { radius: 1.5, height: 0.8, centre: 0.5, masses: 4, spread: 0.6, top: 0.55, ring: [0.55, 0.5], lowest: -0.2, squash: 0.7, tint: [0.86, 0.94, 0.72] }, // prettier-ignore
};
/** Half-width of the shade a form casts, for `scale` 1. */
export const groveShade = (form: GroveForm) => FORMS[form].radius * 0.86;
/** Metres from the root to the lowest leaf, for `scale` 1: how far a bole shows. */
export const groveBole = (form: GroveForm) => FORMS[form].centre - FORMS[form].height * 0.55;

export interface GroveTree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly tone: number;
  readonly form?: GroveForm;
}

/** Past this many metres from the mill a crown is drawn from fewer, larger cards. */
const NEAR_CROWN = 338;

class LeafBuilder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];
  readonly root: number[] = [];
  readonly index: number[] = [];
  get count() {
    return this.position.length / 3;
  }
  vertex(
    p: readonly [number, number, number],
    n: readonly [number, number, number],
    depth: number,
    uv: readonly [number, number],
    tint: readonly number[],
    root: readonly [number, number, number, number]
  ) {
    const k = (1 + depth) / (Math.hypot(n[0], n[1], n[2]) || 1);
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0] * k, n[1] * k, n[2] * k);
    this.uv.push(uv[0], uv[1]);
    this.color.push(tint[0], tint[1], tint[2]);
    this.root.push(root[0], root[1], root[2], root[3]);
  }
  quad(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }
  geometry() {
    const geometry = new THREE.BufferGeometry();
    const set = (name: string, values: number[], size: number) =>
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
    set('position', this.position, 3);
    set('normal', this.normal, 3);
    set('uv', this.uv, 2);
    set('color', this.color, 3);
    set('aHillRoot', this.root, 4);
    geometry.setIndex(this.index);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** One tree's masses: the form's own, with what a hundred years have done to it. */
function masses(form: Form, seed: number): CrownClump[] {
  const roll = (n: number) => hash(seed, n, 91);
  const all = crownClumps({
    count: form.masses,
    spread: form.spread,
    topR: form.top,
    ringTop: form.ring[0],
    ringBottom: form.ring[1],
    lowest: form.lowest,
    seed: roll(0) * 50,
  });
  const lean = (roll(1) - 0.5) * 0.36,
    turn = roll(2) * Math.PI * 2;
  const lost = roll(3) < 0.45 ? 1 + Math.floor(roll(4) * (all.length - 1)) : -1;
  const limb = 1 + Math.floor(roll(5) * (all.length - 1));
  return all
    .map((mass, i) => {
      const out = i === limb ? 1.28 : 0.92 + 0.22 * roll(10 + i);
      return {
        x: mass.x * out + Math.cos(turn) * lean * (mass.y + 0.4),
        y: i === 0 ? 0.3 + 0.3 * roll(6) : mass.y + (roll(30 + i) - 0.5) * 0.2,
        z: mass.z * out + Math.sin(turn) * lean * (mass.y + 0.4),
        r: mass.r * (0.8 + 0.42 * roll(50 + i)),
      };
    })
    .filter((_, i) => i !== lost);
}

function growTree(out: LeafBuilder, tree: GroveTree, seed: number) {
  const name = tree.form ?? 'maple';
  const form = FORMS[name];
  const reach = Math.hypot(tree.x, tree.z);
  const near = reach < NEAR_CROWN;
  const small = name === 'bush' || name === 'thorn';
  const own = masses(form, seed);
  const cloud = createLeafCloud({
    radius: form.radius,
    height: form.height,
    centerY: form.centre,
    clumps: near || small ? own : [...own].sort((a, b) => b.r - a.r).slice(0, 7),
    squash: form.squash,
    seed: hash(seed, 7, 91) * 40,
    shellCards: near && !small ? (reach < 316 ? 5 : 4) : 3,
    innerCards: 1,
    cardScale: near && !small ? (reach < 316 ? 0.92 : 1.02) : 1.2,
  });
  const p = cloud.getAttribute('position'),
    n = cloud.getAttribute('normal'),
    uv = cloud.getAttribute('uv');
  const s = tree.scale;
  const light = 0.84 + 0.26 * hash(seed, 8, 91),
    warm = 1 + (tree.tone - 0.5) * 0.14;
  const tint = [form.tint[0] * light * warm, form.tint[1] * light, (form.tint[2] * light) / warm];
  // `createLeafCloud` writes a card as four triangles, two for each side: 0 1 2, 0 2 3 first.
  for (let card = 0; card < p.count; card += 12) {
    const first = out.count;
    for (const k of [0, 1, 2, 5]) {
      const i = card + k;
      const [nx, ny, nz] = [n.getX(i), n.getY(i), n.getZ(i)];
      out.vertex(
        [tree.x + p.getX(i) * s, tree.y + p.getY(i) * s, tree.z + p.getZ(i) * s],
        [nx, ny, nz],
        Math.hypot(nx, ny, nz) - 1,
        [uv.getX(i), uv.getY(i)],
        tint,
        [tree.x, tree.y, tree.z, s]
      );
    }
    out.quad(first, first + 1, first + 2, first + 3);
  }
  cloud.dispose();
}

/** Tallest a hedge may stand over its root for the seasons to treat it as one (seasonShade.ts). */
const HEDGE_TOP = 1.85;
const HEDGE_TINT = [0.78, 0.86, 0.66] as const;
/** The middle of a leaf cell, where the sheet has no holes, in cell widths. */
const DENSE = [0.24, 0.76] as const;

function growHedge(out: LeafBuilder, run: HedgeRun, groundAt: GroundAt, seed: number) {
  const reach = Math.hypot(run[0].x, run[0].z);
  const near = reach < NEAR_CROWN + 14;
  const cell = Math.floor(hash(seed, 1, 92) * 4);
  const at = (u: number, v: number): [number, number] => [
    ((cell % 2) + DENSE[0] + (DENSE[1] - DENSE[0]) * u) / 2,
    ((cell >> 1) + DENSE[0] + (DENSE[1] - DENSE[0]) * v) / 2,
  ];
  const last = run.length - 1;
  let before = -1;
  run.forEach((point, i) => {
    const back = run[Math.max(0, i - 1)],
      on = run[Math.min(last, i + 1)];
    const length = Math.hypot(on.x - back.x, on.z - back.z) || 1;
    const dx = (on.x - back.x) / length,
      dz = (on.z - back.z) / length;
    // Across the run, and how the ground tips from one side of it to the other.
    const [ax, az] = [-dz, dx];
    const end = i === 0 || i === last;
    const half = (point.width / 2) * (end ? 0.62 : 1);
    const high = point.height * (end ? 0.66 : 1);
    const jog = (hash(seed, i, 93) - 0.5) * 0.5;
    const x = point.x + ax * jog,
      z = point.z + az * jog;
    const left = groundAt(x + ax * half, z + az * half),
      right = groundAt(x - ax * half, z - az * half);
    const ground = (left + right) / 2;
    const root: [number, number, number, number] = [
      run[i - (i % 5)].x,
      ground + Math.max(0, high + 0.5 - HEDGE_TOP),
      run[i - (i % 5)].z,
      -1,
    ];
    const light = 0.82 + 0.3 * noise(x / 9, z / 9, 94);
    const tint = HEDGE_TINT.map((v, k) => v * light * (k === 0 ? 0.92 + 0.2 * noise(x / 23, z / 23, 95) : 1)); // prettier-ignore
    // There and back over the dense middle of the sheet, one way from each point to the next.
    // Laid out by metres the fold fell between two points: both had nearly the same place on
    // the sheet, and the wall between them was one leaf drawn out into a smooth streak.
    const run01 = i % 2;
    const first = out.count;
    const topL = ground + high * (0.86 + 0.24 * hash(seed, i, 96)),
      topR = ground + high * (0.86 + 0.24 * hash(seed, i, 97));
    out.vertex([x + ax * half, left - 0.4, z + az * half], [ax, 0.12, az], 0.85, at(run01, 0), tint, root); // prettier-ignore
    if (near) {
      out.vertex([x + ax * half * 0.72, topL, z + az * half * 0.72], [ax * 0.8, 0.75, az * 0.8], 0.12, at(run01, 0.62), tint, root); // prettier-ignore
      out.vertex([x - ax * half * 0.72, topR, z - az * half * 0.72], [-ax * 0.8, 0.75, -az * 0.8], 0.12, at(run01, 1), tint, root); // prettier-ignore
    } else {
      out.vertex([x, Math.max(topL, topR), z], [0, 1, 0], 0.1, at(run01, 0.8), tint, root);
    }
    out.vertex([x - ax * half, right - 0.4, z - az * half], [-ax, 0.12, -az], 0.85, at(run01, near ? 0.3 : 0), tint, root); // prettier-ignore
    const wide = near ? 4 : 3;
    if (before >= 0)
      for (let k = 0; k + 1 < wide; k++)
        out.quad(before + k, first + k, first + k + 1, before + k + 1);
    if (near && end) out.quad(first, first + 1, first + 2, first + 3);
    before = first;
    if (!near) return;
    // Shoots over the top and out of the sides: what makes a wall of leaf a hedge.
    const sprig = (
      side: number,
      height: number,
      size: number,
      n: readonly [number, number, number],
      depth: number,
      key: number
    ) => {
      const yaw = (hash(seed, i, key) - 0.5) * 0.9;
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw);
      const wx = dx * cos + ax * sin,
        wz = dz * cos + az * sin;
      const c = Math.floor(hash(seed, i, key + 1) * 4);
      const slide = (hash(seed, i, key + 2) - 0.5) * 1.6;
      const lean = side * 0.3;
      const from = out.count;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const)
        out.vertex(
          [
            x + dx * slide + ax * side + wx * u * size - ax * lean * v * size,
            ground + height + v * size * 0.8,
            z + dz * slide + az * side + wz * u * size - az * lean * v * size,
          ],
          n,
          depth + (v < 0 ? 0.15 : 0),
          [((c % 2) + 0.5 + u * 0.48) / 2, ((c >> 1) + 0.5 + v * 0.48) / 2],
          tint,
          root
        );
      out.quad(from, from + 1, from + 2, from + 3);
    };
    const size = 0.95 + 0.5 * hash(seed, i, 98);
    sprig(0, high * 0.86, size, [ax * 0.2, 1, az * 0.2], 0.05, 101);
    if (reach < 316) {
      // On the side the valley sees; by turns on a hedge that runs straight up the hill.
      const out01 = (ax * x + az * z) / reach;
      const side = Math.abs(out01) > 0.35 ? -Math.sign(out01) : i % 2 ? 1 : -1;
      sprig(side * half * 0.86, high * 0.52, size * 1.12, [side * ax, 0.5, side * az], 0.22, 111);
    }
  });
}

/** The hills' trees, bushes and hedges in world metres. */
export function buildHillGrove(
  trees: readonly GroveTree[],
  hedges: readonly HedgeRun[],
  groundAt: GroundAt
): THREE.BufferGeometry {
  const out = new LeafBuilder();
  trees.forEach((tree, i) =>
    growTree(out, tree, Math.round(tree.x * 13) * 7 + Math.round(tree.z * 11) + i)
  );
  hedges.forEach((run, i) =>
    growHedge(out, run, groundAt, Math.round(run[0].x * 7) + Math.round(run[0].z * 5) * 3 + i)
  );
  return out.geometry();
}

const ROOT_PARS = /* glsl */ `
#define USE_INSTANCING
attribute vec4 aHillRoot;
varying float vHillHedge;
mat4 instanceMatrix;
vec3 hillOwn;
`;
const ROOT_BODY = /* glsl */ `
  {
    float hillSize = abs( aHillRoot.w );
    vHillHedge = step( aHillRoot.w, 0.0 );
    hillOwn = ( position - aHillRoot.xyz ) / hillSize;
    instanceMatrix = mat4( hillSize, 0.0, 0.0, 0.0, 0.0, hillSize, 0.0, 0.0, 0.0, 0.0, hillSize, 0.0, aHillRoot.xyz, 1.0 );
  }
#define position hillOwn
`;
/** The bare crown of winter is for trees: a hedge keeps its twigs and stays a wall. */
const BARE = 'if ( uSeasonLeaf.y > 0.5 ) {';

/**
 * Make a foliage material draw the grove. Call it last: it reads the finished program.
 * Both sides of a card are drawn with the normal it was given (`DOUBLE_SIDED` would turn it).
 */
export function plantGrove(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const inner = material.onBeforeCompile;
  const innerKey = material.customProgramCacheKey.bind(material);
  material.vertexColors = true;
  material.side = THREE.DoubleSide;
  material.onBeforeCompile = (shader, renderer) => {
    inner.call(material, shader, renderer);
    if (!shader.vertexShader.includes('void main() {'))
      throw new Error('hillGrove: no main in the leaf program');
    shader.vertexShader =
      ROOT_PARS + shader.vertexShader.replace('void main() {', `void main() {\n${ROOT_BODY}`);
    shader.fragmentShader = `#undef DOUBLE_SIDED\nvarying float vHillHedge;\n${shader.fragmentShader.replace(
      BARE,
      'if ( uSeasonLeaf.y > 0.5 && vHillHedge < 0.5 ) {'
    )}`;
  };
  material.customProgramCacheKey = () => `${innerKey()}_grove1`;
  return material;
}
