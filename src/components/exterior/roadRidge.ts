/**
 * endFarm: draws and plants the hillside the roads go into (`constants/roadRidge.ts` has
 * its shape). The earth goes into the tunnel hill's own mesh, the gritstone that lay down
 * the heap's flanks is set again as crags on the new slopes, and the trees that stood in a
 * tuft on its head are spread over the whole hillside: no draw more.
 */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  fromRoadPortal,
  NO_ROAD_RIDGE,
  ROAD_RIDGE,
  ROAD_RIDGE_ON,
  roadRidgeHeight,
} from '../../constants/roadRidge';
import { hash, noise, smooth } from '../environment/hillMaps';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { lawnRatio } from './earthFoot';
import type { TreeInstance } from '../scenery/InstancedFoliage';

const lerp = THREE.MathUtils.lerp;

/** Lines of the grid: close by the arch, wide apart at the ends. */
function lines(from: number, to: number, fine: readonly [number, number], step: number): number[] {
  const out: number[] = [];
  for (let v = fine[0]; v <= fine[1] + 1e-6; v += step) out.push(v);
  let s = step;
  for (let v = fine[0]; v > from; out.unshift(v))
    v = Math.max(from, v - (s = Math.min(6.5, s * 1.17)));
  s = step;
  for (let v = out[out.length - 1]; v < to; out.push(v))
    v = Math.min(to, v + (s = Math.min(6.5, s * 1.17)));
  return out;
}

/** Tints over the earth's grass picture, whose mean is (0.12, 0.15, 0.045). */
const HAY = [1.28, 1.2, 0.74] as const; // long grass gone to seed
const SCRUB = [0.6, 0.72, 0.42] as const; // bramble and bracken
const SOIL = [1.4, 0.86, 1.5] as const;

/** Where the heap's own surface ends and the ridge has it, behind the portal. */
const HEAP_ENDS = -8;

/** The ridge as one geometry in the tunnel's frame: position, normal, colour, uv. */
export function createRoadRidge(index: number): THREE.BufferGeometry {
  const { half, front, back } = ROAD_RIDGE;
  const xs = lines(-half, half, [-22.4, 22.4], 1.6);
  const zs = lines(back, front, [-11.2, 4.8], 1.6);
  const n = xs.length;
  const position: number[] = [],
    colour: number[] = [],
    uv: number[] = [],
    over: number[] = [];
  const green = [0, 0, 0];
  for (const z of zs)
    for (const x of xs) {
      // The lines of the grid stray, so no slope is ruled; not beside the stone, where they fit.
      const free = smooth(Math.hypot(x, z), 16, 24) * (Math.abs(x) < half ? 1 : 0);
      const px = x + (noise(x * 0.31, z * 0.31, 232) - 0.5) * 1.3 * free,
        pz = z + (noise(x * 0.31, z * 0.31, 233) - 0.5) * 1.3 * free;
      const h = roadRidgeHeight(index, px, pz);
      const [wx, wz] = fromRoadPortal(index, px, pz);
      const ground = sampleSceneryGroundHeight(wx, wz, 256);
      const y = Math.max(NO_ROAD_RIDGE, h);
      over.push(y - ground);
      position.push(px, y, pz);
      lawnRatio(wx, wz, green);
      const patch = noise(px / 8 + 3, pz / 8, 234),
        fine = noise(px / 2.6, pz / 2.6 + 9, 235);
      const rough = smooth(h, 0.2, 2.6) * (0.55 + 0.45 * noise(px / 19, pz / 19, 236));
      const scrub = smooth(patch, 0.58, 0.76) * smooth(h, 0.8, 2.2);
      const slope = Math.hypot(
        roadRidgeHeight(index, px + 1, pz) - roadRidgeHeight(index, px - 1, pz),
        roadRidgeHeight(index, px, pz + 1) - roadRidgeHeight(index, px, pz - 1)
      );
      const byArch = 1 - smooth(Math.hypot(px, pz * 1.4), 13, 30);
      const slip =
        smooth(fine * 0.6 + slope * 0.16 + byArch * 0.16, 0.68, 1.04) * smooth(h, 0.4, 1.6);
      const light = lerp(1, 0.8 + 0.4 * fine, smooth(h, 0, 1.5));
      for (let k = 0; k < 3; k++) {
        let c = lerp(green[k], HAY[k], rough);
        c = lerp(c, SCRUB[k], scrub * 0.8);
        colour.push(lerp(c, SOIL[k], slip * 0.75) * light);
      }
      // Measured up the slope as well, or the grass is drawn out on its steep front.
      uv.push(px, -pz + Math.max(0, h));
    }
  const indices: number[] = [];
  const shows = (i: number) => over[i] > -0.45;
  // Nothing hangs into the way in: the lining and the stone have that.
  const inBore = (i: number) => Math.abs(position[i * 3]) < 8.7 && position[i * 3 + 1] < 8.6;
  const face = (a: number, b: number, c: number) => {
    if (!(shows(a) || shows(b) || shows(c)) || inBore(a) || inBore(b) || inBore(c)) return;
    indices.push(a, b, c);
  };
  const y = (i: number) => position[i * 3 + 1];
  for (let j = 0; j + 1 < zs.length; j++)
    for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i,
        b = a + n;
      // Split along the flatter way, or a bank shows a row of teeth.
      if (Math.abs(y(a) - y(b + 1)) < Math.abs(y(b) - y(a + 1))) {
        face(a, b, b + 1);
        face(a, b + 1, a + 1);
      } else {
        face(a, b, a + 1);
        face(a + 1, b, b + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Its hem takes the lawn's light.
  const normal = g.getAttribute('normal');
  const v = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < normal.count; i++) {
    v.fromBufferAttribute(normal, i)
      .lerp(up, (1 - smooth(over[i], 0, 1)) * 0.85)
      .normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/**
 * The tunnel's hill with the ridge in place of the heap: the heap keeps its cut beside the
 * portal and the core round the bore, and gives up everything behind.
 */
export function joinRoadRidge(hill: THREE.BufferGeometry, index: number): THREE.BufferGeometry {
  const ridge = createRoadRidge(index);
  const p = hill.getAttribute('position');
  const from = hill.getIndex()!.array;
  const kept: number[] = [];
  for (let t = 0; t < from.length; t += 3) {
    const corners = [from[t], from[t + 1], from[t + 2]];
    const core = corners.every(
      (i) => Math.abs(p.getX(i)) < 6.5 && p.getY(i) < 7.5 && p.getZ(i) > -92
    );
    if (core || corners.some((i) => p.getZ(i) > HEAP_ENDS)) kept.push(...corners);
  }
  const cut = hill.clone();
  cut.setIndex(kept);
  // What is left of it keeps under the new slope: its old head stood out of that as a lump.
  const low = cut.getAttribute('position');
  for (let i = 0; i < low.count; i++) {
    const x = low.getX(i),
      y = low.getY(i);
    const h = roadRidgeHeight(index, x, low.getZ(i)) - 0.35;
    if (h > 0.65 && y > h && (Math.abs(x) > 8.7 || y > 8.6)) low.setY(i, h);
  }
  const joined = mergeGeometries([cut, ridge]);
  cut.dispose();
  ridge.dispose();
  if (!joined) throw new Error('Could not join the road ridge to its hill');
  joined.name = 'road-ridge';
  joined.computeBoundingBox();
  joined.computeBoundingSphere();
  return joined;
}

/** Corners a gritstone slab has in `CUTTING_STONE`, and slabs in one bed of it. */
const SLAB = 108,
  BED = 9 * SLAB;
/** Where each bed is set, south and north: across, out, the way it is turned, its size. */
const CRAGS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [
    [-17.5, -2.5, 0.4, 0.55],
    [21.5, 1.5, -0.45, 0.72],
    [-37, -21, 0.1, 0.85],
    [44, -13, -0.2, 0.9],
  ],
  [
    [-19.5, 3.5, 0.5, 0.62],
    [21, -1.5, -0.45, 0.66],
    [-39, -5, 0.1, 0.85],
    [45, -13, -0.2, 0.9],
  ],
];

/** The heap's crags on the new slopes, each slab as deep in the turf as it was. */
export function setRoadCrags(
  stone: THREE.BufferGeometry,
  soil: (x: number, z: number) => number,
  index: number
): THREE.BufferGeometry {
  const from = stone.getAttribute('position');
  const position: number[] = [],
    colour: number[] = [],
    uv: number[] = [];
  const v = new THREE.Vector3(),
    mean = new THREE.Vector3(),
    bed = new THREE.Vector3();
  CRAGS[index].forEach(([cx, cz, turn, size], c) => {
    const first = ((c * 2 + index) % 8) * BED;
    bed.set(0, 0, 0);
    for (let i = 0; i < BED; i++) bed.add(v.fromBufferAttribute(from, first + i));
    bed.divideScalar(BED);
    // The bed fell away sideways, towards its own side; here it falls towards the valley.
    const angle = -Math.sign(bed.x) * (Math.PI / 2) + turn;
    const cos = Math.cos(angle) * size,
      sin = Math.sin(angle) * size;
    const place = (x: number, z: number): [number, number] => [
      cx + (x - bed.x) * cos + (z - bed.z) * sin,
      cz - (x - bed.x) * sin + (z - bed.z) * cos,
    ];
    for (let s = 0; s < 9; s++) {
      const start = first + s * SLAB;
      mean.set(0, 0, 0);
      for (let i = 0; i < SLAB; i++) mean.add(v.fromBufferAttribute(from, start + i));
      mean.divideScalar(SLAB);
      const was = soil(mean.x, mean.z);
      const [mx, mz] = place(mean.x, mean.z);
      // Down to its lowest corner, nearly, or the valley side of it hangs in the air.
      let low = Infinity;
      for (let i = start; i < start + SLAB; i++)
        low = Math.min(low, roadRidgeHeight(index, ...place(from.getX(i), from.getZ(i))));
      const now = lerp(roadRidgeHeight(index, mx, mz), low, 0.6);
      for (let i = start; i < start + SLAB; i++) {
        const [x, z] = place(from.getX(i), from.getZ(i));
        // One corner is not the next one's twin: sheared square, they were blocks set in the slope.
        const key = Math.round(from.getX(i) * 50) + Math.round(from.getY(i) * 50) * 7 + Math.round(from.getZ(i) * 50) * 31; // prettier-ignore
        const off = (n: number) => (hash(key, n, 239) - 0.5) * size;
        position.push(
          x + 0.85 * off(1),
          now + ((from.getY(i) - was) * 0.9 + 0.35 * off(2)) * size - 0.2,
          z + 0.85 * off(3)
        );
        for (let k = 0; k < 3; k++) colour.push(stone.getAttribute('color').getComponent(i, k));
        uv.push(stone.getAttribute('uv').getX(i), stone.getAttribute('uv').getY(i));
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  // Worn: a face turns into the next one unless the edge between them is a sharp one.
  return toCreasedNormals(g, 0.95);
}

/** Loose groups: middle across and out, reach, how many, size. The slope over the arch stays open. */
const GROUPS: readonly (readonly [number, number, number, number, number])[] = [
  [-31, -17, 6, 9, 1.35],
  [25, -30, 7, 10, 1.55],
  [-55, -28, 8, 11, 1.45],
  [47, -20, 6, 8, 1.3],
  [-12, -52, 7, 7, 1.5],
  [72, -44, 9, 11, 1.4],
  [-78, -50, 9, 11, 1.4],
  [34, -62, 9, 9, 1.5],
  // Thorn and young growth along the foot, where it is not steep.
  [-34, 6, 7, 5, 0.6],
  [37, 2, 8, 6, 0.6],
];

/** The trees of one hillside, in the tunnel's frame. */
export function roadRidgeTrees(index: number): TreeInstance[] {
  const trees: TreeInstance[] = [];
  GROUPS.forEach(([gx, gz, reach, count, size], g) => {
    for (let n = 0, tries = 0; n < count && tries < count * 45; tries++) {
      const key = index * 5000 + g * 211 + tries;
      const a = hash(key, 1, 237) * Math.PI * 2,
        d = Math.sqrt(hash(key, 2, 237));
      const x = gx + Math.cos(a) * d * reach * 1.35,
        z = gz + Math.sin(a) * d * reach;
      const h = roadRidgeHeight(index, x, z);
      if (h < 0.9 || (Math.abs(x) < 10 && z > -11)) continue;
      if (CRAGS[index].some(([cx, cz, , s]) => Math.hypot(x - cx, z - cz) < 9 * s)) continue;
      // None on the steep of the front: a sapling there stood out of it like a pin.
      const fall = Math.hypot(
        roadRidgeHeight(index, x + 1, z) - roadRidgeHeight(index, x - 1, z),
        roadRidgeHeight(index, x, z + 1) - roadRidgeHeight(index, x, z - 1)
      );
      if (fall > 1.75) continue;
      const room = size < 1 ? 1.8 : 2.4 + 1.6 * hash(key, 5, 237);
      if (trees.some(({ position: [u, , v] }) => Math.hypot(u - x, v - z) < room)) continue;
      const roots = Math.min(
        ...[-0.6, 0.6].flatMap((o) => [
          roadRidgeHeight(index, x + o, z),
          roadRidgeHeight(index, x, z + o),
        ])
      );
      trees.push({
        position: [x, Math.min(h, roots) - 0.1, z],
        scale: size * (0.72 + 0.42 * (1 - d) + 0.26 * hash(key, 3, 237)),
        type: hash(key, 4, 237) < 0.24 ? 'birch' : 'oak',
      });
      n++;
    }
  });
  return trees;
}

type Plant = (
  kind: 'wildflowers' | 'longGrass' | 'fern',
  x: number,
  z: number,
  seed: number,
  height: number,
  light: number
) => void;
/**
 * Long grass, fern and flowers in drifts on the banks a driver sees, planted with the valley's
 * own. A clump is lit as if it stood on level ground, so each is told how much of the noon sun
 * its slope gets: on the south tunnel's, which faces away from it, they shone like paper.
 */
export function roadRidgeTufts(plant: Plant) {
  if (!ROAD_RIDGE_ON) return;
  for (const index of [0, 1]) {
    const face = Math.sign(fromRoadPortal(index, 0, 1)[1] - fromRoadPortal(index, 0, 0)[1]);
    for (let x = -58; x < 58; x += 1.2)
      for (let z = -22; z < 20; z += 1.2) {
        const key = Math.round(x * 4) * 389 + Math.round(z * 4) + index * 99991;
        const px = x + (hash(key, 1, 241) - 0.5) * 1.7,
          pz = z + (hash(key, 2, 241) - 0.5) * 1.7;
        const h = roadRidgeHeight(index, px, pz);
        if (h < 0.25 || (Math.abs(px) < 10.5 && h < 10.4)) continue;
        const patch = noise(px / 8 + 3, pz / 8, 234),
          drift = noise(px / 4.5 + 7, pz / 4.5, 238);
        const thick = Math.max(smooth(patch, 0.52, 0.72), smooth(drift, 0.56, 0.74));
        // None by itself: seen from the road a lone clump on a slope is a pale dot. The open top
        // over the arch, against the sky, stays short turf.
        const low = 1 - smooth(h, 6.5, 9.5);
        if (hash(key, 3, 241) > 0.8 * thick * low - 0.08) continue;
        const [wx, wz] = fromRoadPortal(index, px, pz);
        const dx = roadRidgeHeight(index, px + 0.5, pz) - roadRidgeHeight(index, px - 0.5, pz),
          dz = roadRidgeHeight(index, px, pz + 0.5) - roadRidgeHeight(index, px, pz - 0.5);
        const sun = (0.77 - face * dz * 0.64) / Math.hypot(dx, 1, dz) / 0.77;
        const light = 0.05 + 0.6 * Math.min(1, Math.max(0, sun));
        const kind = patch > 0.6 ? 'fern' : hash(key, 4, 241) < 0.1 ? 'wildflowers' : 'longGrass';
        const height = (0.6 + 0.5 * thick) * (0.8 + 0.4 * hash(key, 6, 241));
        plant(kind, wx, wz, hash(key, 5, 241), height, light);
      }
  }
}
