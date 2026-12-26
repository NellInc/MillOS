/**
 * The mown grass on the lock's two islands (ART E8): turf in the terrain's own
 * grass picture, so the lockside is of a piece with the bank below it; and its
 * blades, which are drawn only for somebody near.
 */
import * as THREE from 'three';
import { applySeasonTurf } from '../../shaders/seasonShade';
import { CANAL_LEVELS, CANAL_X } from '../../constants/canalLockLayout';
import { LAWNS, LAWN_OUT, lawnIn, lockChance } from './canalLockCraft';

const TOP = CANAL_LEVELS.highCoping;
/** Metres to one tile of the grass picture: half of `TerrainGround`'s, for grass kept mown. */
const TILE = 3.25;
const SIDES = [-1, 1] as const;

/** Slow swells of long and short, dry and lush, 0 to 1. */
function patch(x: number, z: number): number {
  return (
    0.5 +
    0.2 * Math.sin(x * 1.7 + z * 0.9) +
    0.18 * Math.sin(z * 2.3 - x * 1.1 + 1.4) +
    0.12 * Math.sin(x * 4.1 + z * 3.3 + 0.6)
  );
}
/** Turf stands a little proud of the flags, and no two hand's breadths alike. */
const turfHeight = (x: number, z: number, rim: number) =>
  TOP + 0.02 + 0.05 * Math.min(1, rim / 0.22) + 0.018 * patch(x * 2.1, z * 1.9);

/** How far the ground at the lockside stands above the flags: the turf's height, or nothing. */
export function canalLawnRise(x: number, z: number): number {
  const lawn = LAWNS.find((l) => z > l.from && z < l.to);
  if (!lawn) return 0;
  const out = Math.abs(x - CANAL_X);
  const rim = Math.min(
    out - lawnIn(x < CANAL_X ? -1 : 1, z),
    LAWN_OUT - out,
    z - lawn.from,
    lawn.to - z
  );
  return rim > 0 ? turfHeight(x, z, rim) - TOP : 0;
}

interface Sheet {
  p: number[];
  n: number[];
  c: number[];
  uv: number[];
}
const sheet = (): Sheet => ({ p: [], n: [], c: [], uv: [] });
function finish({ p, n, c, uv }: Sheet, name: string) {
  const g = new THREE.BufferGeometry();
  g.name = name;
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeBoundingSphere();
  return g;
}

/** `repeat` is the picture's own tiling, which the terrain does not use. */
export function createCanalLockLawns(repeat = 1) {
  const turf = sheet();
  const blades = sheet();
  const put = (into: Sheet, x: number, y: number, z: number, tone: number, dry: number) => {
    into.p.push(x, y, z);
    into.uv.push(x / TILE / repeat, z / TILE / repeat);
    into.c.push(tone * (1 + 0.16 * dry), tone, tone * (1 - 0.2 * dry));
  };
  for (const side of SIDES)
    for (const { from, to } of LAWNS) {
      const across = 9;
      const along = Math.round((to - from) / 0.26);
      const at = (i: number, j: number) => {
        // Rows close up toward the rims, where the turf turns down to the flags.
        const u = 0.5 - 0.5 * Math.cos((Math.PI * i) / across);
        const v = j / along;
        const z = from + (to - from) * v;
        const inner = lawnIn(side, z);
        const x = CANAL_X + side * (inner + (LAWN_OUT - inner) * u);
        const rim = Math.min((LAWN_OUT - inner) * Math.min(u, 1 - u), z - from, to - z);
        return { x, z, y: turfHeight(x, z, rim), rim };
      };
      for (let i = 0; i < across; i++)
        for (let j = 0; j < along; j++) {
          const a = at(i, j);
          const b = at(i, j + 1);
          const c = at(i + 1, j);
          const d = at(i + 1, j + 1);
          for (const q of side > 0 ? [a, b, c, c, b, d] : [a, c, b, b, c, d]) {
            const grown = patch(q.x, q.z);
            put(turf, q.x, q.y, q.z, 0.72 + 0.34 * grown, 1 - grown);
            const e = 0.12;
            const dx = turfHeight(q.x + e, q.z, q.rim) - turfHeight(q.x - e, q.z, q.rim);
            const dz = turfHeight(q.x, q.z + e, q.rim) - turfHeight(q.x, q.z - e, q.rim);
            const l = Math.hypot(dx, 2 * e, dz);
            turf.n.push(-dx / l, (2 * e) / l, -dz / l);
          }
        }
      // Blades: thick along the rims the mower misses, thin in between.
      const clumps = Math.round((to - from) * 46);
      for (let t = 0; t < clumps; t++) {
        const seed = t + (side + 2) * 1000 + from * 7;
        const z = from + 0.05 + (to - from - 0.1) * lockChance(seed, 1);
        const inner = lawnIn(side, z);
        const wide = LAWN_OUT - inner;
        const where = lockChance(seed, 2);
        const edge = 0.02 + 0.09 * lockChance(seed, 3);
        const off =
          where < 0.2
            ? edge
            : where < 0.4
              ? wide - edge
              : 0.08 + (wide - 0.16) * lockChance(seed, 4);
        const rim = Math.min(off, wide - off, z - from, to - z);
        const cx = CANAL_X + side * (inner + off);
        const long = rim < 0.13 ? 0.085 : 0.045;
        for (let b = 0; b < 4; b++) {
          const turn = lockChance(seed, b + 10) * Math.PI * 2;
          const x = cx + 0.045 * Math.cos(turn * 3);
          const y = turfHeight(x, z, rim) - 0.006;
          const zz = z + 0.045 * Math.sin(turn * 5);
          const tall = long * (0.7 + 0.8 * lockChance(seed, b + 20));
          const lean = tall * 0.55 * lockChance(seed, b + 30);
          const w = 0.0058;
          const [s, c] = [Math.sin(turn), Math.cos(turn)];
          const foot = 0.7 + 0.3 * patch(x, zz);
          const tip = 1.05 + 0.5 * lockChance(seed, b + 40);
          const dry = lockChance(seed, b + 50) - 0.3;
          const corner = [
            [x + c * w, y, zz + s * w, foot],
            [x - c * w, y, zz - s * w, foot],
            [x - s * lean, y + tall, zz + c * lean, tip],
          ] as const;
          // Both ways round: a blade has no back, and is lit as the turf is.
          for (const k of [0, 1, 2, 1, 0, 2]) {
            put(blades, corner[k][0], corner[k][1], corner[k][2], corner[k][3], dry);
            blades.n.push(0, 1, 0);
          }
        }
      }
    }
  return { turf: finish(turf, 'canal-lock-turf'), blades: finish(blades, 'canal-lock-blades') };
}

export function createCanalLockLawnMaterial(map: THREE.Texture) {
  const lawn = new THREE.MeshStandardMaterial({
    name: 'canal-lock-lawn',
    map,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.55,
  });
  applySeasonTurf(lawn);
  return lawn;
}
