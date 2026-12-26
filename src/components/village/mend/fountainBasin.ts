/**
 * The market fountain's basin and its jets (ART finPub, village-14).
 *
 * The delivered model has its water painted on: a ring of 96 flat triangles in opaque milky
 * blue, 32 cm over a stone floor that nobody could see. They are left out, and the water that
 * was laid over them is the only water there is.
 */
import * as THREE from 'three';

/** Where the painted water lies, m: its height, and the inside of the coping. */
const WATER = { y: 1.25, out: 1.31 } as const;

export function mendFountain(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const { index } = source;
  const at = source.getAttribute('position');
  if (!index) return source;
  const kept: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const painted = corners.every(
      (i) =>
        Math.abs(at.getY(i) - WATER.y) < 0.004 && Math.hypot(at.getX(i), at.getZ(i)) < WATER.out
    );
    if (!painted) kept.push(...corners);
  }
  // Another export than the one this knows is left as it is.
  if (index.count - kept.length !== 96 * 3) return source;
  const result = new THREE.BufferGeometry();
  for (const name of Object.keys(source.attributes))
    result.setAttribute(name, source.getAttribute(name));
  result.setIndex(kept);
  result.name = source.name;
  result.userData = source.userData;
  result.boundingBox = source.boundingBox?.clone() ?? null;
  result.boundingSphere = source.boundingSphere?.clone() ?? null;
  return result;
}

const ROUND = 6;
/** The share of its fall a jet holds together for. */
const WHOLE = 0.66;
const LENGTHS = 14;
const DROPS = 11;

/**
 * A jet that thins and wavers as it falls and is drops for its last third. `u` runs down it,
 * so the falling picture runs over the drops as over the jet.
 */
export function brokenJet(
  curve: THREE.Curve<THREE.Vector3>,
  radius: number,
  seed: number
): THREE.BufferGeometry {
  const at: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const [point, way, side, up, spoke] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const frame = (t: number) => {
    curve.getPoint(t, point);
    curve.getTangent(t, way);
    side.set(way.z, 0, -way.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(way, side).normalize();
  };
  for (let i = 0; i <= LENGTHS; i += 1) {
    const f = i / LENGTHS;
    const t = WHOLE * f;
    frame(t);
    const shake = f * f;
    const wide =
      radius * (1 - 0.42 * f) * (1 + 0.34 * shake * Math.sin(i * 2.3 + seed * 1.7)) +
      (i === LENGTHS ? -0.55 * radius * 0.58 : 0);
    const off = 0.012 * shake * Math.sin(i * 1.4 + seed * 2.9);
    for (let k = 0; k <= ROUND; k += 1) {
      const a = (k / ROUND) * Math.PI * 2;
      spoke.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      at.push(
        point.x + side.x * off + spoke.x * wide,
        point.y + spoke.y * wide,
        point.z + side.z * off + spoke.z * wide
      );
      normal.push(spoke.x, spoke.y, spoke.z);
      uv.push(t, k / ROUND);
      if (i && k) {
        const [b, c] = [i * (ROUND + 1) + k, (i - 1) * (ROUND + 1) + k];
        index.push(c - 1, c, b - 1, c, b, b - 1);
      }
    }
  }
  const chance = (n: number) => {
    const s = Math.sin(n * 78.233 + seed * 37.719) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let n = 0; n < DROPS; n += 1) {
    const t = WHOLE + 0.02 + ((0.97 - WHOLE) * (n + 0.6 * chance(n))) / DROPS;
    frame(t);
    const fat = radius * (0.2 + 0.36 * chance(n + 20));
    const long = fat * (1.8 + 2.2 * chance(n + 40));
    const drift = (chance(n + 60) - 0.5) * 0.05 * (0.4 + n / DROPS);
    const first = at.length / 3;
    // An eight-sided drop drawn out along its fall.
    for (const [s, u, w] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as const) {
      spoke.set(0, 0, 0).addScaledVector(side, s).addScaledVector(up, u).addScaledVector(way, w);
      const r = w ? long : fat;
      at.push(
        point.x + side.x * drift + spoke.x * r,
        point.y + spoke.y * r,
        point.z + side.z * drift + spoke.z * r
      );
      normal.push(spoke.x, spoke.y, spoke.z);
      uv.push(t, 0.5 + 0.3 * s);
    }
    for (const [s, u, w] of [
      [0, 2, 4],
      [2, 1, 4],
      [1, 3, 4],
      [3, 0, 4],
      [2, 0, 5],
      [1, 2, 5],
      [3, 1, 5],
      [0, 3, 5],
    ])
      index.push(first + s, first + u, first + w);
  }
  const jet = new THREE.BufferGeometry();
  jet.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  jet.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  jet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  jet.setIndex(index);
  return jet;
}
