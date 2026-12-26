/**
 * Stones of the river bank and the lake shore (art entry E15): dull grey field
 * stone, its corners worn round, moss on its shoulder and damp at its foot. It
 * is made to be sunk by half, and it spreads where it goes into the ground: a
 * stone that turns under at the turf looks as if it hung over it.
 */
import * as THREE from 'three';

/** How far down its own height a stone is set. */
export const STONE_SUNK = 0.5;

const DRY = new THREE.Color('#797a76');
const PALE = new THREE.Color('#93938c');
const DAMP = new THREE.Color('#4a4a42');
const MOSS = new THREE.Color('#5c6a37');
const GRASS = ['#33521f', '#466a2a', '#5a7d35'].map((hex) => new THREE.Color(hex));

/** The faces it broke along, as directions and how far out each lies. */
function faces(seed: number) {
  const cut: [THREE.Vector3, number][] = [[new THREE.Vector3(0.1, 1, -0.06).normalize(), 0.8]];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.399963 + seed,
      y = 0.85 - 1.55 * ((i + 0.5) / 11);
    const flat = Math.sqrt(1 - y * y);
    const far = 0.82 + 0.2 * Math.abs(Math.sin(seed * 3.1 + i * 12.9898));
    cut.push([new THREE.Vector3(Math.cos(a) * flat, y, Math.sin(a) * flat), far]);
  }
  return cut;
}

/** About 1 m across, resting at y 0 with `STONE_SUNK` of it below. */
export function buildBankStone(detail: 1 | 2 | 3): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, 2 ** detail - 1);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const at = ball.getAttribute('position');
  // Three hands out a corner per triangle; the stone is one skin.
  const known = new Map<string, number>();
  const position: number[] = [],
    index: number[] = [];
  const cut = faces(1.7);
  const d = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    d.fromBufferAttribute(at, i).normalize();
    const key = `${d.x.toFixed(4)},${d.y.toFixed(4)},${d.z.toFixed(4)}`;
    let n = known.get(key);
    if (n === undefined) {
      n = position.length / 3;
      known.set(key, n);
      // Soft least of the faces: flat on a face, round over an edge.
      let sum = 0;
      for (const [way, far] of cut) {
        const facing = d.dot(way);
        if (facing > 0.05) sum += Math.pow(facing / far, 14);
      }
      let r = Math.pow(sum, -1 / 14);
      r *=
        1 +
        0.02 * Math.sin(d.x * 9 + 1) * Math.sin(d.y * 11) +
        0.014 * Math.sin(d.z * 17 + d.x * 13);
      position.push(d.x * r * 0.58, d.y * r * 0.36, d.z * r * 0.45);
    }
    index.push(n);
  }
  let low = Infinity,
    high = -Infinity;
  for (let i = 1; i < position.length; i += 3) {
    low = Math.min(low, position[i]);
    high = Math.max(high, position[i]);
  }
  const sink = low + (high - low) * STONE_SUNK;
  const g = new THREE.BufferGeometry();
  for (let i = 0; i < position.length; i += 3) {
    position[i + 1] -= sink;
    const spread = 1 + 1.3 * Math.max(0, 0.11 - position[i + 1]);
    position[i] *= spread;
    position[i + 2] *= spread;
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const normal = g.getAttribute('normal');
  const color: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < normal.count; i++) {
    const x = position[i * 3],
      y = position[i * 3 + 1],
      z = position[i * 3 + 2];
    const up = normal.getY(i);
    const grain = Math.sin(x * 23 + z * 9) * Math.sin(z * 19 - y * 31);
    c.copy(DRY).lerp(PALE, THREE.MathUtils.clamp(0.35 + 0.5 * up + 0.22 * grain, 0, 1));
    // Moss keeps to the shaded shoulder, in patches.
    const moss = THREE.MathUtils.smoothstep(
      up * 0.55 - x * 0.7 - z * 0.5 + 0.35 * Math.sin(x * 11 + 2) * Math.sin(z * 13),
      0.3,
      0.75
    );
    c.lerp(MOSS, moss * 0.62);
    // Damp, and the soil's own shade, for a hand's breadth above the ground.
    c.lerp(DAMP, 0.85 * (1 - THREE.MathUtils.smoothstep(y, 0.0, 0.13)));
    color.push(c.r, c.g, c.b);
  }
  if (detail > 1) growGrass(g, color, detail === 3 ? 130 : 64);
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.name = `bank-stone-${detail}`;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Turf the mower cannot reach: blades that lean out from the stone's foot, all round. */
function growGrass(g: THREE.BufferGeometry, color: number[], blades: number) {
  const position = Array.from(g.getAttribute('position').array),
    normal = Array.from(g.getAttribute('normal').array),
    index = Array.from(g.index!.array);
  const stone = position.slice();
  const random = (n: number) => {
    const s = Math.sin(n * 91.7 + 4.1) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let i = 0; i < blades; i++) {
    const a = ((i + 0.8 * random(i)) / blades) * Math.PI * 2;
    const cos = Math.cos(a),
      sin = Math.sin(a);
    // Out to the stone's own skin at the turf, this way.
    let foot = 0;
    for (let k = 0; k < stone.length; k += 3)
      if (Math.abs(stone[k + 1]) < 0.09) {
        const along = stone[k] * cos + stone[k + 2] * sin;
        if (Math.abs(stone[k + 2] * cos - stone[k] * sin) < 0.12) foot = Math.max(foot, along);
      }
    foot -= 0.01 + 0.03 * random(i + 40);
    // In tufts, with bare places between.
    const tuft = 0.5 + 0.5 * Math.sin(a * 5 + 1.3) * Math.sin(a * 3 + 0.4);
    const tall = 0.05 + 0.08 * random(i + 80) + 0.13 * tuft,
      lean = 0.03 + 0.09 * random(i + 120),
      aside = 0.1 * (random(i + 160) - 0.5),
      half = 0.014 + 0.009 * random(i + 200);
    const from = position.length / 3;
    const c = GRASS[i % 3];
    for (const [out, side, y, shade] of [
      [foot, -half, -0.03, 0.55],
      [foot, half, -0.03, 0.55],
      [foot + lean, aside, tall, 1.15],
    ]) {
      position.push(cos * out - sin * side, y, sin * out + cos * side);
      normal.push(cos * 0.35, 0.94, sin * 0.35);
      color.push(c.r * shade, c.g * shade, c.b * shade);
    }
    // Both ways round, one normal: neither side of a blade is black.
    index.push(from, from + 1, from + 2, from, from + 2, from + 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
}
