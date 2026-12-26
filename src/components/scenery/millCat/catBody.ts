import * as THREE from 'three';
import { BONE, CAT_BONES, EYE, HEAD_SCALE, JOINT, PARENT, onHead, type CatBone } from './catRig';

/**
 * A cat's skin, made from the muscles under it.
 *
 * Each part of the body is a simple rounded shape fixed to a bone, and the skin
 * is the smooth surface that wraps them all (a distance field, walked with
 * surface nets). One set of shapes therefore gives the standing body that is
 * skinned to the bones AND, posed first and wrapped afterwards, a cat curled up
 * asleep, whose folds are true folds and not a bent tube.
 */
type V3 = readonly [number, number, number];
interface Shape {
  bone: number;
  /** A tapered rod from `a` to `b`, or an egg of radii `r` about `a`. */
  a: V3;
  b?: V3;
  r: V3;
  /** An egg's lean about the cat's left-right axis. */
  lean?: number;
  /** How softly it joins what came before it, in metres. */
  k: number;
}
/** Shapes that melt into one another, then join the body as one. */
interface Limb {
  shapes: Shape[];
  /** How softly the whole limb joins the body. */
  join: number;
}

const rod = (bone: CatBone, a: V3, b: V3, ra: number, rb: number, k: number): Shape => ({
  bone: BONE[bone],
  a,
  b,
  r: [ra, rb, 0],
  k,
});
const egg = (bone: CatBone, a: V3, r: V3, k: number, lean = 0): Shape => ({
  bone: BONE[bone],
  a,
  r,
  lean,
  k,
});
const headEgg = (x: number, y: number, z: number, r: V3, k: number, lean = 0) =>
  egg(
    'head',
    onHead(x, y, z),
    [r[0] * HEAD_SCALE, r[1] * HEAD_SCALE, r[2] * HEAD_SCALE],
    k * HEAD_SCALE,
    lean
  );
const headRod = (a: V3, b: V3, ra: number, rb: number, k: number) =>
  rod('head', onHead(...a), onHead(...b), ra * HEAD_SCALE, rb * HEAD_SCALE, k * HEAD_SCALE);

const BOTH = [
  ['L', 1],
  ['R', -1],
] as const;

function catShapes(): Limb[] {
  const trunk: Shape[] = [
    egg('chest', [0, 0.197, 0.078], [0.054, 0.066, 0.072], 0.035, 0.12),
    egg('ribs', [0, 0.202, 0.014], [0.057, 0.063, 0.078], 0.045),
    egg('loin', [0, 0.201, -0.062], [0.0545, 0.0575, 0.078], 0.045, -0.04),
    egg('pelvis', [0, 0.206, -0.138], [0.0505, 0.05, 0.064], 0.045, -0.12),
    egg('chest', [0, 0.196, 0.122], [0.041, 0.047, 0.034], 0.04),
    rod('neck', [0, 0.224, 0.094], [0, 0.263, 0.144], 0.05, 0.0445, 0.035),
    rod('nape', [0, 0.263, 0.144], [0, 0.294, 0.176], 0.0445, 0.0415, 0.025),
  ];
  for (const [side, x] of BOTH)
    trunk.push(
      egg(`scapula${side}`, [x * 0.032, 0.212, 0.094], [0.02, 0.05, 0.034], 0.03, 0.2),
      egg(`arm${side}`, [x * 0.039, 0.162, 0.086], [0.023, 0.043, 0.03], 0.03, 0.75),
      egg(`thigh${side}`, [x * 0.036, 0.176, -0.136], [0.029, 0.061, 0.053], 0.036, -0.42),
      egg(`shank${side}`, [x * 0.043, 0.118, -0.122], [0.022, 0.034, 0.034], 0.026, 0.7)
    );
  const limbs: Limb[] = [{ shapes: trunk, join: 0 }];
  for (const [side, x] of BOTH) {
    const [elbow, wrist] = [JOINT[`fore${side}`], JOINT[`paw${side}`]];
    limbs.push({
      join: 0.016,
      shapes: [
        rod(`arm${side}`, [x * 0.039, 0.165, 0.085], elbow, 0.0225, 0.0205, 0),
        rod(`fore${side}`, elbow, [wrist[0], wrist[1] + 0.008, wrist[2]], 0.0205, 0.0138, 0.012),
        rod(
          `paw${side}`,
          [wrist[0], wrist[1] + 0.004, wrist[2]],
          [wrist[0], 0.017, 0.087],
          0.0138,
          0.0138,
          0.01
        ),
        egg(`paw${side}`, [x * 0.0365, 0.0125, 0.0965], [0.0165, 0.0125, 0.0215], 0.01),
        ...[-0.0112, -0.0038, 0.0038, 0.0112].map((dx, i) =>
          egg(
            `paw${side}`,
            [x * 0.0365 + dx, 0.0086, 0.1115 + (i === 1 || i === 2 ? 0.0042 : 0)],
            [0.0052, 0.0084, 0.0092],
            0.0035
          )
        ),
      ],
    });
  }
  for (const [side, x] of BOTH) {
    const [knee, heel] = [JOINT[`shank${side}`], JOINT[`heel${side}`]];
    limbs.push({
      join: 0.014,
      shapes: [
        rod(`shank${side}`, [knee[0], knee[1], knee[2] - 0.01], heel, 0.026, 0.0122, 0),
        // The point of the hock.
        egg(
          `heel${side}`,
          [heel[0], heel[1] + 0.004, heel[2] - 0.004],
          [0.0088, 0.012, 0.009],
          0.008
        ),
        rod(`heel${side}`, heel, [x * 0.04, 0.02, -0.17], 0.0122, 0.0126, 0.01),
        egg(`toe${side}`, [x * 0.039, 0.0122, -0.157], [0.0155, 0.0122, 0.0225], 0.01),
        ...[-0.0104, -0.0035, 0.0035, 0.0104].map((dx, i) =>
          egg(
            `toe${side}`,
            [x * 0.039 + dx, 0.0082, -0.1405 + (i === 1 || i === 2 ? 0.0038 : 0)],
            [0.0049, 0.008, 0.0086],
            0.0035
          )
        ),
      ],
    });
  }
  limbs.push({
    join: 0.014,
    shapes: [
      // Skull, brow, then the broad cheeks a grown cat has.
      headEgg(0, 0.0065, 0.03, [0.0405, 0.0365, 0.045], 0),
      headEgg(0, 0.022, 0.044, [0.026, 0.0165, 0.026], 0.016, 0.45),
      ...[1, -1].map((x) => headEgg(x * 0.0235, -0.012, 0.037, [0.0225, 0.023, 0.0275], 0.012)),
      // The bridge of the nose, the two pads the whiskers grow from, the chin.
      headRod([0, 0.0095, 0.066], [0, -0.0065, 0.0895], 0.0135, 0.0072, 0.012),
      headEgg(0, -0.018, 0.069, [0.0185, 0.0145, 0.0185], 0.01),
      ...[1, -1].map((x) => headEgg(x * 0.0088, -0.0165, 0.0815, [0.0108, 0.0092, 0.0112], 0.006)),
      headEgg(0, -0.0305, 0.0725, [0.0098, 0.0075, 0.0105], 0.007),
    ],
  });
  const links = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'tail7'] as const;
  const girth = [0.0178, 0.0162, 0.0152, 0.0146, 0.0142, 0.0136, 0.0122, 0.0088];
  limbs.push({
    join: 0.016,
    shapes: links.map((link, i) => {
      const from = JOINT[link];
      const to = links[i + 1] ? JOINT[links[i + 1]] : ([0, from[1], from[2] - 0.036] as V3);
      return rod(link, from, to, girth[i], girth[i + 1], i ? 0.0015 : 0);
    }),
  });
  return limbs;
}
const LIMBS = catShapes();
/** Eye sockets, pressed into the finished head. */
const SOCKETS = BOTH.map(([, x]) => ({
  at: onHead(x * (EYE.x + 0.0012), EYE.y, EYE.z + 0.0052),
  r: (EYE.radius - 0.0004) * HEAD_SCALE,
}));

/** A shape put where the pose has it, ready to be measured from any point. */
interface Placed {
  bone: number;
  egg: boolean;
  a: Float64Array;
  /** A rod's far end less its near end; an egg's three axes, one after another. */
  m: Float64Array;
  r: V3;
  k: number;
  /** Centre and reach of a ball that holds it. */
  ball: readonly [number, number, number, number];
}
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _rest = new THREE.Matrix4();
const _lean = new THREE.Matrix4();

function place(shape: Shape, bones: readonly THREE.Matrix4[]): Placed {
  const j = JOINT[CAT_BONES[shape.bone]];
  const bone = bones[shape.bone];
  const at = (p: V3, out: THREE.Vector3) =>
    out.set(p[0] - j[0], p[1] - j[1], p[2] - j[2]).applyMatrix4(bone);
  at(shape.a, _v);
  const a = Float64Array.from([_v.x, _v.y, _v.z]);
  if (shape.b) {
    at(shape.b, _w);
    const m = Float64Array.from([_w.x - _v.x, _w.y - _v.y, _w.z - _v.z]);
    const far = Math.hypot(m[0], m[1], m[2]) / 2 + Math.max(shape.r[0], shape.r[1]);
    return {
      bone: shape.bone,
      egg: false,
      a,
      m,
      r: shape.r,
      k: shape.k,
      ball: [a[0] + m[0] / 2, a[1] + m[1] / 2, a[2] + m[2] / 2, far],
    };
  }
  _rest.extractRotation(bone).multiply(_lean.makeRotationX(shape.lean ?? 0));
  const e = _rest.elements;
  return {
    bone: shape.bone,
    egg: true,
    a,
    m: Float64Array.from([e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]),
    r: shape.r,
    k: shape.k,
    ball: [a[0], a[1], a[2], Math.max(...shape.r)],
  };
}

function measure(s: Placed, x: number, y: number, z: number): number {
  const px = x - s.a[0];
  const py = y - s.a[1];
  const pz = z - s.a[2];
  const m = s.m;
  if (!s.egg) {
    const long = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
    const t = Math.min(1, Math.max(0, (px * m[0] + py * m[1] + pz * m[2]) / long));
    return Math.hypot(px - m[0] * t, py - m[1] * t, pz - m[2] * t) - s.r[0] - (s.r[1] - s.r[0]) * t;
  }
  const u = (px * m[0] + py * m[1] + pz * m[2]) / s.r[0];
  const v = (px * m[3] + py * m[4] + pz * m[5]) / s.r[1];
  const w = (px * m[6] + py * m[7] + pz * m[8]) / s.r[2];
  const k0 = Math.sqrt(u * u + v * v + w * w);
  const a = u / s.r[0];
  const b = v / s.r[1];
  const c = w / s.r[2];
  const k1 = Math.sqrt(a * a + b * b + c * c);
  return k1 < 1e-9 ? -Math.min(s.r[0], s.r[1], s.r[2]) : (k0 * (k0 - 1)) / k1;
}
const join = (a: number, b: number, k: number) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** How finely the skin is cut: the size of a cell on the body, and on the head and paws. */
export interface Cut {
  body: number;
  fine: number;
}
export const CLOSE_CUT: Cut = { body: 0.0115, fine: 0.0058 };
export const FAR_CUT: Cut = { body: 0.024, fine: 0.017 };

/** Grid lines from `from` to `to`, close together inside the `fine` spans. */
function lines(from: number, to: number, cut: Cut, fine: readonly (readonly [number, number])[]) {
  const out = [from];
  while (out[out.length - 1] < to) {
    const x = out[out.length - 1];
    let step = cut.body;
    for (const [a, b] of fine) {
      const away = x < a ? a - x : x > b ? x - b : 0;
      step = Math.min(step, cut.fine + away * 0.35);
    }
    out.push(x + step);
  }
  return Float64Array.from(out);
}

export interface CatSkin {
  position: Float32Array;
  /** Triangles, wound outwards. */
  index: Uint32Array;
  /** For each point, up to four bones and how much of it each carries. */
  bones: Uint16Array;
  weights: Float32Array;
  /** Where the point is on the cat standing at rest: what its coat is painted from. */
  rest: Float32Array;
}

/** Steps from one bone to another through the skeleton, up to three. */
const APART = (() => {
  const n = CAT_BONES.length;
  const apart = new Uint8Array(n * n).fill(9);
  for (let i = 0; i < n; i += 1) {
    apart[i * n + i] = 0;
    const parent = PARENT[CAT_BONES[i]];
    if (parent) apart[i * n + BONE[parent]] = apart[BONE[parent] * n + i] = 1;
  }
  for (let k = 0; k < n; k += 1)
    for (let i = 0; i < n; i += 1)
      for (let j = 0; j < n; j += 1)
        apart[i * n + j] = Math.min(apart[i * n + j], apart[i * n + k] + apart[k * n + j]);
  return apart;
})();

/**
 * Wrap a skin round the cat as `bones` pose it. `tight` keeps parts that only lie
 * against each other (a tail on a flank) apart, for a curled cat.
 */
export function wrapCat(bones: readonly THREE.Matrix4[], cut: Cut, tight = false): CatSkin {
  return atOnce(wrapping(bones, cut, tight));
}
/** Run a job made of small pieces to its end. */
export function atOnce<T>(job: Generator<void, T>): T {
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}
/** The same, a few milliseconds at a time: it stops for breath at every `yield`. */
export function* wrapping(
  bones: readonly THREE.Matrix4[],
  cut: Cut,
  tight: boolean
): Generator<void, CatSkin> {
  const limbs = LIMBS.map((limb) => ({
    join: tight && limb.join ? Math.min(limb.join, 0.006) : limb.join,
    shapes: limb.shapes.map((shape) => place(shape, bones)),
  }));
  const placed = limbs.flatMap((limb) => limb.shapes);
  const head = bones[BONE.head];
  // Asleep there is no eye to see, so its socket is closed over.
  const sockets = (tight ? [] : SOCKETS).map(({ at, r }) => {
    const j = JOINT.head;
    _v.set(at[0] - j[0], at[1] - j[1], at[2] - j[2]).applyMatrix4(head);
    return [_v.x, _v.y, _v.z, r] as const;
  });
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const headSpan = [0, 1, 2].map(() => [Infinity, -Infinity] as [number, number]);
  for (const s of placed)
    for (let i = 0; i < 3; i += 1) {
      low[i] = Math.min(low[i], s.ball[i] - s.ball[3]);
      high[i] = Math.max(high[i], s.ball[i] + s.ball[3]);
      if (s.bone === BONE.head) {
        headSpan[i][0] = Math.min(headSpan[i][0], s.ball[i] - s.ball[3] * 0.8);
        headSpan[i][1] = Math.max(headSpan[i][1], s.ball[i] + s.ball[3] * 0.8);
      }
    }
  const pad = cut.body * 1.5;
  const [xs, ys, zs] = [0, 1, 2].map((i) =>
    lines(low[i] - pad, high[i] + pad, cut, i === 1 ? [[0, 0.018], headSpan[1]] : [headSpan[i]])
  );
  const [nx, ny, nz] = [xs.length, ys.length, zs.length];
  const field = new Float32Array(nx * ny * nz).fill(1);

  // Fill the field a block at a time, measuring only what is near the block.
  const BLOCK = 7;
  const near: { join: number; shapes: Placed[] }[] = limbs.map((l) => ({
    join: l.join,
    shapes: [],
  }));
  for (let bz = 0; bz < nz; bz += BLOCK) {
    yield;
    for (let by = 0; by < ny; by += BLOCK)
      for (let bx = 0; bx < nx; bx += BLOCK) {
        const ex = Math.min(nx, bx + BLOCK);
        const ey = Math.min(ny, by + BLOCK);
        const ez = Math.min(nz, bz + BLOCK);
        const cx = (xs[bx] + xs[ex - 1]) / 2;
        const cy = (ys[by] + ys[ey - 1]) / 2;
        const cz = (zs[bz] + zs[ez - 1]) / 2;
        const half = Math.hypot(xs[ex - 1] - cx, ys[ey - 1] - cy, zs[ez - 1] - cz);
        let any = false;
        for (let l = 0; l < limbs.length; l += 1) {
          near[l].shapes.length = 0;
          for (const s of limbs[l].shapes)
            if (
              Math.hypot(s.ball[0] - cx, s.ball[1] - cy, s.ball[2] - cz) <
              s.ball[3] + half + 0.045
            ) {
              near[l].shapes.push(s);
              any = true;
            }
        }
        if (!any) continue;
        for (let z = bz; z < ez; z += 1)
          for (let y = by; y < ey; y += 1)
            for (let x = bx; x < ex; x += 1) {
              const px = xs[x];
              const py = ys[y];
              const pz = zs[z];
              let whole = 1;
              for (const limb of near) {
                let part = 1;
                for (const s of limb.shapes) part = join(part, measure(s, px, py, pz), s.k);
                whole = join(whole, part, limb.join);
              }
              if (whole < 0.03)
                for (const [sx, sy, sz, r] of sockets) {
                  const hollow = r - Math.hypot(px - sx, py - sy, pz - sz);
                  whole = -join(-whole, -hollow, 0.003);
                }
              field[x + nx * (y + ny * z)] = whole;
            }
      }
  }

  // Surface nets: one point in every cell the skin passes through.
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const points: number[] = [];
  const at = (x: number, y: number, z: number) => x + nx * (y + ny * z);
  const corner = [0, 0, 0];
  for (let z = 0; z < nz - 1; z += 1) {
    if (z % 24 === 0) yield;
    for (let y = 0; y < ny - 1; y += 1)
      for (let x = 0; x < nx - 1; x += 1) {
        let inside = 0;
        for (let c = 0; c < 8; c += 1)
          if (field[at(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2))] < 0) inside += 1;
        if (inside === 0 || inside === 8) continue;
        let n = 0;
        corner[0] = corner[1] = corner[2] = 0;
        for (let axis = 0; axis < 3; axis += 1)
          for (let c = 0; c < 8; c += 1) {
            if ((c >> axis) & 1) continue;
            const d = c | (1 << axis);
            const f0 = field[at(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2))];
            const f1 = field[at(x + (d & 1), y + ((d >> 1) & 1), z + (d >> 2))];
            if (f0 < 0 === f1 < 0) continue;
            const t = f0 / (f0 - f1);
            const p = [xs[x + (c & 1)], ys[y + ((c >> 1) & 1)], zs[z + (c >> 2)]];
            const q = [xs[x + (d & 1)], ys[y + ((d >> 1) & 1)], zs[z + (d >> 2)]];
            for (let i = 0; i < 3; i += 1) corner[i] += p[i] + (q[i] - p[i]) * t;
            n += 1;
          }
        cell[at(x, y, z)] = points.length / 3;
        points.push(corner[0] / n, corner[1] / n, corner[2] / n);
      }
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  yield;
  for (let z = 1; z < nz - 1; z += 1)
    for (let y = 1; y < ny - 1; y += 1)
      for (let x = 1; x < nx - 1; x += 1) {
        const here = field[at(x, y, z)] < 0;
        if (here !== field[at(x + 1, y, z)] < 0)
          quad(
            cell[at(x, y - 1, z - 1)],
            cell[at(x, y, z - 1)],
            cell[at(x, y, z)],
            cell[at(x, y - 1, z)],
            !here
          );
        if (here !== field[at(x, y + 1, z)] < 0)
          quad(
            cell[at(x - 1, y, z - 1)],
            cell[at(x - 1, y, z)],
            cell[at(x, y, z)],
            cell[at(x, y, z - 1)],
            !here
          );
        if (here !== field[at(x, y, z + 1)] < 0)
          quad(
            cell[at(x - 1, y - 1, z)],
            cell[at(x, y - 1, z)],
            cell[at(x, y, z)],
            cell[at(x - 1, y, z)],
            !here
          );
      }

  const position = Float32Array.from(points);
  // Asleep, the cat's own weight flattens it where it lies.
  if (tight) for (let i = 1; i < position.length; i += 3) position[i] = Math.max(0, position[i]);
  const count = position.length / 3;
  const N = CAT_BONES.length;
  let weight = new Float32Array(count * N);
  const reach = new Float32Array(N);
  for (let v = 0; v < count; v += 1) {
    if (v % 800 === 0) yield;
    reach.fill(1);
    let best = 0;
    for (const s of placed) {
      const d = Math.max(0, measure(s, position[v * 3], position[v * 3 + 1], position[v * 3 + 2]));
      if (d < reach[s.bone]) reach[s.bone] = d;
      if (reach[s.bone] < reach[best]) best = s.bone;
    }
    let sum = 0;
    for (let b = 0; b < N; b += 1) {
      const w = APART[best * N + b] > 2 ? 0 : (0.0045 / (reach[b] + 0.0045)) ** 4;
      weight[v * N + b] = w;
      sum += w;
    }
    for (let b = 0; b < N; b += 1) weight[v * N + b] /= sum;
  }
  // Ease the weights along the skin, so a joint bends over its width.
  if (!tight) {
    const scale = Math.max(1, Math.round((4 * CLOSE_CUT.body) / cut.body));
    const heads = new Uint32Array(count);
    for (let pass = 0; pass < scale; pass += 1) {
      yield;
      const next = new Float32Array(weight);
      heads.fill(1);
      for (let t = 0; t < index.length; t += 3)
        for (let e = 0; e < 3; e += 1) {
          const a = index[t + e];
          const b = index[t + ((e + 1) % 3)];
          heads[a] += 1;
          for (let k = 0; k < N; k += 1) next[a * N + k] += weight[b * N + k];
        }
      for (let v = 0; v < count; v += 1) for (let k = 0; k < N; k += 1) next[v * N + k] /= heads[v];
      weight = next;
    }
  }

  const skinBones = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const rest = new Float32Array(count * 3);
  const undo = bones.map((bone, i) => {
    const j = JOINT[CAT_BONES[i]];
    return new THREE.Matrix4().makeTranslation(...j).multiply(_rest.copy(bone).invert());
  });
  yield;
  for (let v = 0; v < count; v += 1) {
    let sum = 0;
    for (let slot = 0; slot < 4; slot += 1) {
      let best = 0;
      for (let b = 1; b < N; b += 1) if (weight[v * N + b] > weight[v * N + best]) best = b;
      const w = weight[v * N + best];
      weight[v * N + best] = -1;
      skinBones[v * 4 + slot] = w > 0 ? best : 0;
      skinWeights[v * 4 + slot] = Math.max(0, w);
      sum += Math.max(0, w);
    }
    for (let slot = 0; slot < 4; slot += 1) {
      const w = (skinWeights[v * 4 + slot] /= sum);
      if (!w) continue;
      _v.fromArray(position, v * 3).applyMatrix4(undo[skinBones[v * 4 + slot]]);
      rest[v * 3] += _v.x * w;
      rest[v * 3 + 1] += _v.y * w;
      rest[v * 3 + 2] += _v.z * w;
    }
  }
  return {
    position,
    index: Uint32Array.from(index),
    bones: skinBones,
    weights: skinWeights,
    rest,
  };
}

const REST_HEAD = LIMBS[5].shapes.map((shape) =>
  place(
    shape,
    CAT_BONES.map((name) => new THREE.Matrix4().makeTranslation(...JOINT[name]))
  )
);
/** How far forward the face is at a place on it, in the head's own unscaled metres. */
export function headDepth(x: number, y: number): number {
  let z = 0.13;
  for (let i = 0; i < 60; i += 1) {
    const [px, py, pz] = onHead(x, y, z);
    let d = 1;
    for (const s of REST_HEAD) d = join(d, measure(s, px, py, pz), s.k);
    if (d < 0.00005) break;
    z -= (d * 0.8) / HEAD_SCALE;
  }
  return z;
}
