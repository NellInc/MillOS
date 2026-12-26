/**
 * Field stones (endFarm). Every loose stone in the valley's plots was a grey
 * twelve-sided ball with flat faces. The same stone, in the same place and of the
 * same size, is worn round: its edges gone, its foot dark with damp, and lichen on
 * the side that sees the sky.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { smoothNoise } from '../../utils/textureGenerator';

type Shaped = THREE.BufferGeometry & { parameters?: { radius?: number; detail?: number } };

const _colour = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const LICHEN = new THREE.Color('#a9aa93');
const MOSS = new THREE.Color('#5d6a3a');
const DAMP = new THREE.Color('#3a352b');

/** One stone about the origin, half a metre and a bit across; `seed` picks its lumps. */
function worn(seed: number, detail: number): THREE.BufferGeometry {
  // A small one keeps the ball's own twelve sides; the light runs over them (`finish`).
  const ball = detail
    ? new THREE.IcosahedronGeometry(1, detail)
    : new THREE.DodecahedronGeometry(1.1, 0);
  const at = ball.getAttribute('position');
  // A stone lies on its broad side, and no two of its sides are alike.
  const cuts = [0, 1, 2, 3, 4].map((k) => {
    const a = seed * 2.4 + k * 2.39996,
      y = 0.75 - k * 0.36;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    return new THREE.Vector4(
      Math.cos(a) * r,
      y,
      Math.sin(a) * r,
      0.74 + 0.14 * ((k * 0.618 + seed) % 1)
    );
  });
  for (let i = 0; i < at.count; i++) {
    _p.fromBufferAttribute(at, i);
    let reach =
      1.02 + 0.16 * (smoothNoise(_p.x * 1.7 + seed * 9 + 20, _p.y * 1.7 + _p.z * 2.1 + 30) - 0.5);
    for (const c of cuts) {
      const d = _p.x * c.x + _p.y * c.y + _p.z * c.z;
      // Worn flats: the plane cuts in softly, so no edge is left.
      if (d > 0.3) reach = -0.05 * Math.log(Math.exp(-reach / 0.05) + Math.exp(-c.w / d / 0.05));
    }
    reach += 0.035 * (smoothNoise(_p.x * 6 + seed * 5 + 50, _p.y * 6 - _p.z * 7 + 60) - 0.5);
    _p.multiplyScalar(reach);
    at.setXYZ(i, _p.x, _p.y, _p.z);
  }
  return ball;
}
const KINDS = 5;
const stones = new Map<number, THREE.BufferGeometry>();
/** A copy of one of the five stones. Only a boulder has the finer skin: there are hundreds. */
function stoneLike(seed: number, size: number): THREE.BufferGeometry {
  const kind = Math.floor(seed * KINDS),
    detail = size < 0.24 ? 0 : size < 0.6 ? 1 : 2;
  const key = kind * 4 + detail;
  let stone = stones.get(key);
  if (!stone) stones.set(key, (stone = worn(kind + 1.37, detail)));
  return stone.clone();
}

/** A stone's own colour, its lichen, and the damp it stands in, at each corner. */
function finish(stone: THREE.BufferGeometry, base: THREE.Color, seed: number) {
  // The faces share their corners again, so the light runs over them.
  const at = stone.getAttribute('position');
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) =>
    `${Math.round(at.getX(i) * 2e4)},${Math.round(at.getY(i) * 2e4)},${Math.round(at.getZ(i) * 2e4)}`;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i);
    b.fromBufferAttribute(at, i + 1).sub(a);
    c.fromBufferAttribute(at, i + 2).sub(a);
    _n.crossVectors(b, c);
    for (let k = 0; k < 3; k++) {
      const sum = sums.get(key(i + k));
      if (sum) sum.add(_n);
      else sums.set(key(i + k), _n.clone());
    }
  }
  stone.computeBoundingBox();
  const { min, max } = stone.boundingBox!;
  const tall = Math.max(0.02, max.y - min.y);
  const normals = new Float32Array(at.count * 3),
    colours = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    _n.copy(sums.get(key(i))!)
      .normalize()
      .toArray(normals, i * 3);
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const mottle = smoothNoise(x * 9 + seed * 3 + 40, z * 9 + y * 5 + 40);
    const spot = smoothNoise(x * 17 + 80, z * 17 - y * 13 + 80);
    const rise = (y - min.y) / tall;
    _colour.copy(base).multiplyScalar(0.78 + 0.32 * mottle);
    _colour.lerp(LICHEN, 0.5 * THREE.MathUtils.smoothstep(spot + 0.25 * _n.y, 0.68, 0.86));
    _colour.lerp(MOSS, 0.5 * THREE.MathUtils.smoothstep(mottle + 0.4 * (0.6 - rise), 0.62, 0.86));
    _colour.lerp(DAMP, 0.55 * (1 - THREE.MathUtils.smoothstep(rise, 0.18, 0.62)));
    _colour.toArray(colours, i * 3);
  }
  stone.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  stone.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return stone;
}

/** A stone at a place: `half` its half sizes before it is worn. */
export function fieldStone(
  at: readonly [number, number, number],
  half: readonly [number, number, number],
  colour: string,
  yaw = 0
): THREE.BufferGeometry {
  const seed = Math.abs(Math.sin(at[0] * 12.9898 + at[2] * 78.233) * 43758.5453) % 1;
  const stone = stoneLike(seed, Math.max(...half));
  stone
    .scale(...half)
    .rotateY(yaw)
    .translate(...at);
  return finish(stone, new THREE.Color(colour), seed);
}

/** Grey, brown grey or mossy grey, as stone is: not a leaf, a sack, a lamp or a coal. */
function isStone(part: THREE.BufferGeometry): boolean {
  const { radius = 0, detail = 1 } = (part as Shaped).parameters ?? {};
  if (part.type !== 'DodecahedronGeometry' || detail !== 0 || radius < 0.13) return false;
  const c = part.getAttribute('color');
  _colour.setRGB(c.getX(0), c.getY(0), c.getZ(0)).getHSL(_hsl, THREE.SRGBColorSpace);
  return _hsl.s <= 0.2 && _hsl.l >= 0.24 && _hsl.l <= 0.72;
}

const corners = new Map<number, THREE.BufferGeometry>();
const _from = new THREE.Matrix4();
const _to = new THREE.Matrix4();

/** The finished parts with each faceted stone among them worn round where it lies. */
export function wearStones(parts: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  if (!artOn('endFarm')) return parts;
  return parts.map((part) => {
    if (!isStone(part)) return part;
    const radius = (part as Shaped).parameters!.radius!;
    let whole = corners.get(radius);
    if (!whole) corners.set(radius, (whole = new THREE.DodecahedronGeometry(radius, 0)));
    // Where four of its corners went says how it was stretched, turned and moved.
    const picks = [0, 1, 2, 30];
    const frame = (g: THREE.BufferGeometry, out: THREE.Matrix4) => {
      const p = picks.map((i) =>
        new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i)
      );
      return out.set(
        p[0].x,
        p[1].x,
        p[2].x,
        p[3].x,
        p[0].y,
        p[1].y,
        p[2].y,
        p[3].y,
        p[0].z,
        p[1].z,
        p[2].z,
        p[3].z,
        1,
        1,
        1,
        1
      );
    };
    frame(whole, _from);
    if (Math.abs(_from.determinant()) < 1e-9) return part;
    frame(part, _to).multiply(_from.invert());
    const e = _to.elements;
    const seed = Math.abs(Math.sin(e[12] * 12.9898 + e[14] * 78.233) * 43758.5453) % 1;
    const stone = stoneLike(seed, radius);
    stone.scale(radius, radius, radius).applyMatrix4(_to);
    const c = part.getAttribute('color');
    finish(stone, new THREE.Color(c.getX(0), c.getY(0), c.getZ(0)), seed);
    part.dispose();
    return stone;
  });
}
