/**
 * Where the wheat of the farm's two plots is rooted (E7), and the stubble it
 * leaves. The combine's lanes, run and timing are `farmHarvest.ts`'s; the drills
 * only have to stand inside the crop it cuts.
 */
import * as THREE from 'three';
import { FIELD_CENTRE_Z, HALF_CROP, HARVEST_LANES } from '../../simulation/farmHarvest';
import { hash } from '../../utils/textureGenerator';
import { DRILL_ROWS, PATCH } from './wheatPlants';

export interface WheatRoot {
  x: number;
  z: number;
  /** 0 to 1, constant for this patch. */
  seed: number;
  /** How much of the circuit is done when the knife reaches it. */
  cut: number;
  /** Share of a patch's width across the drills: narrow beside the sprayer's wheels. */
  wide: number;
}

/** Four drills of patches fill the cutter bar. */
const DRILLS = [-1.5, -0.5, 0.5, 1.5].map((n) => [n * PATCH.x, 1] as const);
/**
 * The sprayer's lanes: two wheels a metre and three quarters apart went up and
 * down here in spring, and nothing has stood in their marks since.
 */
const SPRAYED: readonly number[] = [1, 6];
const WHEELED = [
  [-1.27, 0.6],
  [-0.36, 0.94],
  [0.36, 0.94],
  [1.27, 0.6],
] as const;
/** How far past the ends of its lane a drill may run. */
export const RAGGED = 0.5;

/**
 * Where the plough has come to, as metres from the plot's middle, when `left` of
 * the lanes are still stubble. It works back from the last lane to the first.
 */
export function ploughFront(left: number): number {
  const at = THREE.MathUtils.clamp(left, 0, 1) * HARVEST_LANES.length;
  const lane = Math.min(HARVEST_LANES.length - 1, Math.floor(at));
  return HARVEST_LANES[lane] + (at - lane - 0.5) * 3;
}

/** Two slow waves, so neighbouring drills end near one another but not in line. */
const wander = (n: number, side: number) =>
  0.3 * Math.sin(n * 0.83 + side * 2.1) + 0.2 * Math.sin(n * 2.17 + side * 4.7);

/** Last to be cut first, so harvesting is only a shorter run of the same buffer. */
export function wheatRoots(): readonly WheatRoot[] {
  const roots: WheatRoot[] = [];
  HARVEST_LANES.forEach((lane, index) =>
    (SPRAYED.includes(index) ? WHEELED : DRILLS).forEach(([offset, wide], d) => {
      const drill = index * DRILLS.length + d;
      const from = -HALF_CROP + PATCH.z / 2 + wander(drill, 0),
        to = HALF_CROP - PATCH.z / 2 + wander(drill, 1);
      const patches = Math.round((to - from) / PATCH.z) + 1;
      for (let i = 0; i < patches; i++) {
        const seed = hash(drill * 7 + 3, i + 11);
        const along = from + ((to - from) * i) / (patches - 1) + (hash(i, drill) - 0.5) * 0.09;
        const inside = Math.min(HALF_CROP - 0.01, Math.max(0.01 - HALF_CROP, along));
        const cut =
          (index + 0.5 + ((index % 2 ? -1 : 1) * inside) / (2 * HALF_CROP)) / HARVEST_LANES.length;
        roots.push({
          x: lane + offset + (seed - 0.5) * 0.07 + 0.05 * Math.sin(along * 0.7 + index),
          z: FIELD_CENTRE_Z + along,
          seed,
          cut,
          wide,
        });
      }
    })
  );
  return roots.sort((a, b) => b.cut - a.cut);
}

/** The lie of the crop: long low swells, thin at the ends of the drills. */
export function cropHeight({ x, z, seed }: WheatRoot): number {
  const swell = 0.05 * Math.sin(x * 0.31 + z * 0.23) + 0.035 * Math.sin(x * 0.9 - z * 0.61);
  const some = hash(seed * 997, 3);
  return (1 + swell) * (0.95 + 0.1 * some) * (1 - outer(x, z) * (0.1 + 0.3 * hash(seed * 991, 5)));
}

/** 1 at the rim of the crop and in the drills along the refuge, 0 a stride inside. */
export function outer(x: number, z: number): number {
  const { smoothstep } = THREE.MathUtils;
  const end = smoothstep(Math.abs(z - FIELD_CENTRE_Z), HALF_CROP - 0.8, HALF_CROP - 0.1);
  const flank = Math.max(...FLANKS.map((edge) => 1 - smoothstep(Math.abs(x - edge), 0.45, 0.8)));
  return Math.max(end, flank);
}
/** The four long sides of the crop: outside the first and last lanes, and along the refuge. */
export const FLANKS = [
  HARVEST_LANES[0] - 1.5,
  HARVEST_LANES[3] + 1.5,
  HARVEST_LANES[4] - 1.5,
  HARVEST_LANES[HARVEST_LANES.length - 1] + 1.5,
] as const;

/** How far behind its neighbours a patch ripens, 0 to 1, in broad drifts. */
export function lateness({ x, z, seed }: WheatRoot): number {
  const drift =
    0.5 +
    0.3 * Math.sin(x * 0.19 + z * 0.13 + 0.6 * Math.sin(z * 0.56 - x * 0.38)) +
    0.13 * Math.sin(z * 0.41 - x * 0.83);
  return THREE.MathUtils.clamp(drift + (seed - 0.5) * 0.34, 0, 1);
}

/** Stand a patch, or its stubble, on its root: along the drill, either way round. */
export function placePatch(node: THREE.Object3D, root: WheatRoot) {
  node.position.set(root.x, 0, root.z);
  node.rotation.set(0, (root.seed > 0.5 ? Math.PI : 0) + (hash(root.seed * 613, 9) - 0.5) * 0.1, 0);
  node.scale.set(root.wide, 1, 1);
}

/** A clump of the crop's ragged edge: where it stands, which way is out, and when it falls. */
export interface FringeRoot {
  x: number;
  z: number;
  /** Turns the clump's +x out of the crop. */
  yaw: number;
  seed: number;
  cut: number;
}

/**
 * The stalks that lean out past the drills, thin and short, all round the crop
 * and down both sides of the refuge. Last to be cut first, like the roots.
 */
export function fringeRoots(): readonly FringeRoot[] {
  const out: FringeRoot[] = [];
  const add = (x: number, z: number, yaw: number) => {
    const n = out.length;
    const lane = HARVEST_LANES.reduce(
      (best, at, i) => (Math.abs(at - x) < Math.abs(HARVEST_LANES[best] - x) ? i : best),
      0
    );
    const along = THREE.MathUtils.clamp(z - FIELD_CENTRE_Z, 0.01 - HALF_CROP, HALF_CROP - 0.01);
    out.push({
      x,
      z,
      yaw: yaw + (hash(n, 871) - 0.5) * 0.9,
      seed: hash(n, 873),
      cut: (lane + 0.5 + ((lane % 2 ? -1 : 1) * along) / (2 * HALF_CROP)) / HARVEST_LANES.length,
    });
  };
  FLANKS.forEach((edge, i) => {
    const way = i % 2 ? 1 : -1;
    for (let k = 0; k < 38; k++)
      if (hash(k, 875 + i) > 0.12)
        add(
          edge + way * (0.16 * hash(k, 879 + i) - 0.1),
          FIELD_CENTRE_Z + ((k + 0.5) / 38 - 0.5) * 2 * HALF_CROP,
          way > 0 ? 0 : Math.PI
        );
  });
  HARVEST_LANES.forEach((lane, index) => {
    for (const side of [-1, 1])
      for (let k = 0; k < 7; k++) {
        const x = lane + ((k + 0.5) / 7 - 0.5) * 3;
        const drill = index * 4 + Math.min(3, Math.floor((k / 7) * 4));
        add(
          x,
          FIELD_CENTRE_Z + side * (HALF_CROP + 0.08) + wander(drill, side > 0 ? 1 : 0),
          side > 0 ? -Math.PI / 2 : Math.PI / 2
        );
      }
  });
  return out.sort((a, b) => b.cut - a.cut);
}

/** What the knife leaves of one patch: four drills of cut straws, 72 triangles. */
export function drilledStubble(): THREE.BufferGeometry {
  const points: number[] = [],
    colours: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const foot = new THREE.Color('#8a7047'),
    top = new THREE.Color('#e6cd98'),
    shade = new THREE.Color();
  // Every straw cut square stands beside one or two broken to a point.
  for (let i = 0; i < 52; i++) {
    const x = DRILL_ROWS[i % 4] + (hash(i, 501) - 0.5) * 0.065,
      z = ((i + 0.5) / 52 - 0.5) * PATCH.z * 1.04 + (hash(i, 503) - 0.5) * 0.04;
    const yaw = hash(i, 509) * Math.PI,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const w = 0.0055 + 0.0045 * hash(i, 511),
      h = 0.11 + 0.1 * hash(i, 521);
    const dx = (hash(i, 523) - 0.5) * 0.07,
      dz = (hash(i, 541) - 0.5) * 0.07;
    const start = points.length / 3;
    const square = i % 13 < 5;
    for (const t of [0, 1])
      for (const side of t && !square ? [0] : [-1, 1]) {
        const wide = square ? w : w * 1.5;
        points.push(
          x + c * wide * side + dx * t,
          h * t + side * t * 0.006,
          z + s * wide * side + dz * t
        );
        normals.push(dx, 1, dz);
        shade
          .copy(foot)
          .lerp(top, t)
          .multiplyScalar(0.82 + 0.26 * hash(i, 547))
          .toArray(colours, colours.length);
      }
    if (square) indices.push(start, start + 1, start + 3, start, start + 3, start + 2);
    else indices.push(start, start + 1, start + 2);
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.name = 'drilled-stubble';
  return g;
}

/**
 * Clumps of the plot's margin: down both sides, clear of the combine's turns,
 * and at the scarecrow's feet. Farm-local to the plot.
 */
export function marginClumps(): { x: number; z: number; seed: number }[] {
  const out: { x: number; z: number; seed: number }[] = [];
  const add = (x: number, z: number) => out.push({ x, z, seed: hash(out.length, 841) });
  const west = HARVEST_LANES[0] - 1.5,
    east = HARVEST_LANES[HARVEST_LANES.length - 1] + 1.5;
  for (let i = 0; i < 46; i++) {
    const z = FIELD_CENTRE_Z + ((i + 0.5) / 46 - 0.5) * 21 + (hash(i, 851) - 0.5) * 0.5;
    // Thick against the crop, thinning into the lawn.
    add(west - 0.5 - 1.9 * hash(i, 853) ** 1.7, z);
    add(east + 0.5 + 1.9 * hash(i, 857) ** 1.7, z);
  }
  // A few round the scarecrow's post; the rest of its strip is only litter.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(0.075 + 0.55 * Math.cos(a), FIELD_CENTRE_Z + 1.5 * Math.sin(a) + (i % 2 ? 0.3 : -0.3));
  }
  return out;
}
