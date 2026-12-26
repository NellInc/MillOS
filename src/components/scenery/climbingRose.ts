/**
 * A rose or an ivy up a wall: canes, leaves and blooms.
 *
 * The village's climbers were a dozen green balls on a lattice. This hangs
 * leaves instead, each two triangles folded along its rib, thick where the canes
 * run and thin at the edge, for fewer triangles than the balls took. Everything
 * comes from the seed, so the same plant grows every time.
 */
import * as THREE from 'three';
import { GardenPlot } from '../garden/gardenPlot';
import { SPECIES } from '../garden/plantMarks';

type Point = readonly [number, number, number];

/** What a climber is added to: a `PlotGeometry`, or anything that takes the same two calls. */
interface Bed {
  add(geometry: THREE.BufferGeometry, colour: string): void;
  beam(a: Point, b: Point, width: number, colour: string): void;
}

export interface Climber {
  /** Foot of the plant at the wall, and which way the wall faces (turn about Y; 0 is +Z). */
  foot: Point;
  yaw?: number;
  width: number;
  height: number;
  leaves: number;
  seed: number;
  greens: readonly string[];
  blooms: readonly string[];
  wood: string;
}

export function climbingRose(bed: Bed, plant: Climber): void {
  const { foot, yaw = 0, width, height, leaves, seed, greens, blooms, wood } = plant;
  const chance = (i: number, k: number) => {
    const n = Math.sin(i * 12.9898 + k * 78.233 + seed * 37.719) * 43758.5453;
    return n - Math.floor(n);
  };
  const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(...foot);
  const at = new THREE.Vector3();
  const place = (x: number, y: number, z: number): Point => {
    at.set(x, y, z).applyMatrix4(turn);
    return [at.x, at.y, at.z];
  };
  // Three canes fan out from the foot and wander as they rise.
  const cane = (k: number, t: number) =>
    (k - 1) * width * 0.3 * Math.min(1, t * 2.2) +
    width * 0.1 * Math.sin(t * 7 + k * 2.1 + seed) * Math.min(1, t * 3);
  const reach = [0.86, 1, 0.78];
  for (let k = 0; k < 3; k++)
    for (let s = 0; s < 6; s++) {
      const [a, b] = [s / 6, (s + 1) / 6];
      bed.beam(
        place(cane(k, a), a * height * reach[k], 0.03),
        place(cane(k, b), b * height * reach[k], 0.03),
        0.022 - 0.012 * a,
        wood
      );
    }
  if (bed instanceof GardenPlot && bed.planted) {
    // Sprays of leaves along the canes, thick low down and thin at the ends.
    const out = turn.elements;
    const face: Point = [out[8], 0.35, out[10]];
    const sprays = Math.round(leaves / 5);
    for (let i = 0; i < sprays; i++) {
      const k = i % 3;
      const t = (i + chance(i, 1)) / sprays;
      const r = (0.125 - 0.045 * t) * (0.65 + 0.7 * chance(i, 8));
      const x = cane(k, t) + (chance(i, 2) + chance(i, 7) - 1) * width * (0.34 - 0.16 * t);
      const y = 0.05 + t * height * reach[k];
      const green = greens[Math.floor(chance(i, 9) * greens.length)];
      // Long sprays, close to the wall; a turned wall swaps the two level sides.
      const [wide, deep] = [r * 1.05, r * 0.72];
      const across = Math.abs(out[0]);
      const half: Point = [
        wide * across + deep * (1 - across),
        r * 1.75,
        deep * across + wide * (1 - across),
      ];
      bed.leaves(place(x, y, 0.045 + 0.05 * chance(i, 3)), half, green, SPECIES.rose);
      if (!blooms.length || t < 0.1 || chance(i, 11) > 0.42) continue;
      const head = place(
        x + (chance(i, 14) - 0.5) * r * 1.4,
        y + (chance(i, 15) - 0.3) * r * 1.6,
        0.07 + deep
      );
      bed.bloom(
        head,
        0.042 + 0.018 * chance(i, 12),
        blooms[i % blooms.length],
        face,
        SPECIES.double
      );
    }
    return;
  }
  // ART E3: goes when E3 is on for good (kites and octahedra).
  /** A leaf: a kite folded along its rib, facing out of the wall. */
  const leaf = (x: number, y: number, z: number, size: number, i: number, colour: string) => {
    const half = size * 0.42;
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          ...[0, size * 0.5, 0, -half, 0, size * 0.2, 0, -size * 0.6, 0],
          ...[0, size * 0.5, 0, 0, -size * 0.6, 0, half, 0, size * 0.2],
        ],
        3
      )
    );
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(12), 2));
    g.rotateZ((chance(i, 4) - 0.5) * 2.4)
      .rotateX((chance(i, 5) - 0.65) * 0.9)
      .rotateY((chance(i, 6) - 0.5) * 1.1)
      .translate(x, y, z)
      .applyMatrix4(turn);
    g.computeVertexNormals();
    bed.add(g, colour);
  };
  for (let i = 0; i < leaves; i++) {
    const k = i % 3;
    const t = Math.pow(chance(i, 1), 0.8);
    const spread = width * (0.2 - 0.07 * t);
    const x = cane(k, t) + (chance(i, 2) + chance(i, 7) - 1) * spread;
    const y = 0.06 + t * height * reach[k];
    const z = 0.05 + 0.09 * chance(i, 3) * (1 - 0.4 * t);
    leaf(x, y, z, 0.1 + 0.055 * chance(i, 8), i, greens[Math.floor(chance(i, 9) * greens.length)]);
  }
  // Blooms stand just clear of the leaves, in loose twos and threes.
  if (!blooms.length) return;
  const count = Math.round(leaves / 16);
  for (let i = 0; i < count; i++) {
    const k = i % 3;
    const t = 0.18 + 0.8 * chance(i, 11);
    const size = 0.034 + 0.016 * chance(i, 12);
    const g = new THREE.OctahedronGeometry(size, 0)
      .scale(1.15, 1, 0.7)
      .rotateZ(chance(i, 13) * 1.5)
      .translate(
        cane(k, t) + (chance(i, 14) - 0.5) * width * 0.26,
        t * height * reach[k],
        0.15 + 0.03 * chance(i, 15)
      )
      .applyMatrix4(turn);
    bed.add(g, blooms[i % blooms.length]);
  }
}
