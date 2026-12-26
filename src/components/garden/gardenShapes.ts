/**
 * The three shapes every garden plant is made of (art entry E3), each about one
 * unit in half width and laid on the first cell of the sheet; `gardenCell`
 * moves it to the plant's own.
 */
import * as THREE from 'three';
import { encodeFoliageDepth } from '../scenery/leafCloud';
import { stream } from '../scenery/valleyTrees/sprayPixels';
import { SHEET_COLUMNS, SHEET_ROWS } from './gardenSheet';

const UP = new THREE.Vector3(0, 1, 0);

class Cards {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly index: number[] = [];

  /** A card round `at`, `across` and `along` its half sides; `turn` quarter turns of the picture. */
  add(
    at: THREE.Vector3,
    across: THREE.Vector3,
    along: THREE.Vector3,
    normal: (p: THREE.Vector3) => THREE.Vector3,
    turn = 0,
    mirror = false
  ) {
    const from = this.position.length / 3;
    const p = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : -1,
        v = k > 1 ? 1 : -1;
      p.copy(at).addScaledVector(across, u).addScaledVector(along, v);
      this.position.push(p.x, p.y, p.z);
      const n = normal(p);
      this.normal.push(n.x, n.y, n.z);
      let s = mirror ? -u : u,
        t = v;
      for (let q = 0; q < turn; q++) [s, t] = [-t, s];
      this.uv.push((s * 0.5 + 0.5) / SHEET_COLUMNS, (t * 0.5 + 0.5) / SHEET_ROWS);
    }
    this.index.push(from, from + 1, from + 2, from, from + 2, from + 3);
  }

  geometry(name: string) {
    const g = new THREE.BufferGeometry();
    g.name = name;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    return g;
  }
}

/**
 * A mound of leaves: cards laid over a ball like shingles, each tipped out of
 * the round so that its leaves break the outline, and two dark ones across the
 * heart, so that nothing shows through.
 */
export function leafMound(cards: number, half: number, name: string, seed = 1.7) {
  const rand = stream(seed);
  const all = new Cards();
  const out = new THREE.Vector3(),
    face = new THREE.Vector3(),
    across = new THREE.Vector3(),
    along = new THREE.Vector3(),
    at = new THREE.Vector3();
  const round = (p: THREE.Vector3) =>
    p
      .clone()
      .setY(p.y + 0.25)
      .normalize();
  const hearts = cards > 8 ? 2 : 1;
  for (let i = 0; i < hearts; i++) {
    across.set(Math.cos(i * 1.7), 0, Math.sin(i * 1.7)).multiplyScalar(0.62);
    all.add(at.set(0, 0, 0), across, along.set(0, 0.62, 0), round);
  }
  for (let i = 0; i < cards - hearts; i++) {
    // From the crown down to a little under the middle, on the golden angle.
    const y = 0.94 - (1.5 * (i + 0.5)) / (cards - hearts);
    const r = Math.sqrt(1 - y * y),
      a = i * 2.39996 + rand() * 0.4;
    out.set(Math.cos(a) * r, y, Math.sin(a) * r);
    face
      .copy(out)
      .add(new THREE.Vector3(rand() - 0.5, rand() - 0.2, rand() - 0.5).multiplyScalar(1.7))
      .normalize();
    across.crossVectors(Math.abs(face.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP, face);
    across.normalize();
    along.crossVectors(face, across);
    const size = half * (0.8 + 0.4 * rand());
    const roll = (rand() - 0.5) * 1.4;
    const a1 = across.clone().multiplyScalar(Math.cos(roll)).addScaledVector(along, Math.sin(roll));
    const a2 = along
      .clone()
      .multiplyScalar(Math.cos(roll))
      .addScaledVector(across, -Math.sin(roll));
    all.add(
      at.copy(out).multiplyScalar((0.98 - half * 0.52) * (0.8 + 0.36 * rand())),
      a1.multiplyScalar(size),
      a2.multiplyScalar(size),
      round,
      Math.floor(rand() * 4),
      rand() < 0.5
    );
  }
  const g = all.geometry(name);
  // Dark in the heart and under the skirt, where the sky does not reach.
  return encodeFoliageDepth(g, (x, y, z) => {
    const inside = 1 - Math.min(1, Math.hypot(x, y, z) / 0.95);
    return inside * 1.25 + Math.max(0, -y) * 0.45;
  });
}

/** `leafSeed` on the parts of a flower: under 0 the season leaves it alone, over -0.5 it is no bark. */
export const HEART_SEED = -0.2,
  HEAD_SEED = -0.25,
  SPIKE_SEED = -0.3;

/**
 * A flower looking along +Y, and a spike standing up it. Every flower carries
 * both and the material closes the half it is not (`gardenMaterial.ts`). The
 * head is one picture bent into a shallow bowl with a smaller one standing in it,
 * so that it has petals behind petals from the side too; the spike is two cards
 * crossed.
 */
export function flowerHead() {
  const all = new Cards();
  const grid: [number, number][] = [];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) grid.push([i, j]);
  const ring = [0, 1, 2, 5, 8, 7, 6, 3];
  // Outer petals droop a little; the heart is a dome above them, turned a sixth.
  for (const [size, lift, fall, turn] of [
    [1, 0.02, 0.16, 0],
    [0.64, 0.42, 0.44, 1.05],
  ]) {
    const from = all.position.length / 3,
      c = Math.cos(turn) * size,
      s = Math.sin(turn) * size;
    for (const [u, v] of grid) {
      const r = Math.hypot(u, v),
        x = u * c - v * s,
        z = u * s + v * c;
      all.position.push(x, lift - fall * r * r * 0.5, z);
      const n = new THREE.Vector3(x * 0.45, 1, z * 0.45).normalize();
      all.normal.push(n.x, n.y, n.z);
      all.uv.push((u * 0.5 + 0.5) / SHEET_COLUMNS, (v * 0.5 + 0.5) / SHEET_ROWS);
    }
    for (let k = 0; k < 8; k++) all.index.push(from + 4, from + ring[(k + 1) % 8], from + ring[k]);
  }
  const heads = all.position.length / 3;
  for (const a of [0.4, 0.4 + Math.PI / 2])
    all.add(
      new THREE.Vector3(),
      new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
      new THREE.Vector3(0, 0.56, 0),
      (p) => new THREE.Vector3(p.x, 0.7, p.z).normalize()
    );
  const g = all.geometry('garden-flower');
  const seeds = new Float32Array(g.getAttribute('position').count).fill(SPIKE_SEED);
  seeds.fill(HEAD_SEED, 0, heads / 2).fill(HEART_SEED, heads / 2, heads);
  g.setAttribute('leafSeed', new THREE.BufferAttribute(seeds, 1));
  return g;
}
