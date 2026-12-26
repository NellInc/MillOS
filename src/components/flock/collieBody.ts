import * as THREE from 'three';
import { softSolid, type Field } from '../models/softSolid';
import {
  BONE,
  COLLIE_BONES,
  JOINT,
  PARENT,
  TAIL_LINK,
  type CollieBone,
  type V3,
} from './collieRig';

/**
 * A black and white working collie, made from the shapes under its coat (art entry
 * G4, own modelling: D-121). Each part is a rounded shape fixed to a bone; one skin
 * is drawn round them all, combed into locks, painted by where it lies, and hung
 * on the bones by how near each is. Head and body are cut apart so that the face
 * can be cut finer.
 */
interface Shape {
  bone: number;
  field: Field;
  k: number;
}
const { smoothstep } = THREE.MathUtils;

const rod = (bone: CollieBone, a: V3, b: V3, ra: number, rb: number, k = 0.03): Shape => {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const over = 1 / (dx * dx + dy * dy + dz * dz);
  return {
    bone: BONE[bone],
    k,
    field: (x, y, z) => {
      const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
      const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) * over));
      return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - ra - (rb - ra) * t;
    },
  };
};
/** An egg of radii `r`, leaning nose down by `lean`. */
const egg = (bone: CollieBone, c: V3, r: V3, k = 0.045, lean = 0): Shape => {
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  return {
    bone: BONE[bone],
    k,
    field: (x, y, z) => {
      const [px, qy, qz] = [x - c[0], y - c[1], z - c[2]];
      const py = qy * cos + qz * sin,
        pz = qz * cos - qy * sin;
      const [u, v, w] = [px / r[0], py / r[1], pz / r[2]];
      const k0 = Math.sqrt(u * u + v * v + w * w);
      if (k0 < 1e-6) return -Math.min(r[0], r[1], r[2]);
      const [a, b, e] = [u / r[0], v / r[1], w / r[2]];
      return (k0 * (k0 - 1)) / Math.sqrt(a * a + b * b + e * e);
    },
  };
};
const BOTH = [
  ['L', 1],
  ['R', -1],
] as const;

function bodyShapes(): Shape[] {
  const out: Shape[] = [
    egg('chest', [0, 0.402, 0.1], [0.09, 0.135, 0.15], 0.05, 0.2),
    egg('ribs', [0, 0.412, -0.03], [0.095, 0.128, 0.15], 0.06),
    egg('loin', [0, 0.428, -0.16], [0.084, 0.107, 0.13], 0.06, -0.05),
    egg('pelvis', [0, 0.442, -0.275], [0.083, 0.09, 0.1], 0.07, -0.15),
    rod('neck', [0, 0.468, 0.165], [0, 0.565, 0.245], 0.09, 0.075, 0.05),
    rod('nape', [0, 0.565, 0.245], [0, 0.64, 0.325], 0.074, 0.055, 0.03),
    // The ruff: a deep white bib under the throat, and the mane over the withers.
    egg('neck', [0, 0.44, 0.198], [0.09, 0.118, 0.08], 0.05, -0.35),
    egg('chest', [0, 0.5, 0.115], [0.07, 0.055, 0.1], 0.05, -0.25),
  ];
  for (const [side, s] of BOTH) {
    const [elbow, wrist, paw] = [
      JOINT[`fore${side}`],
      JOINT[`pastern${side}`],
      JOINT[`paw${side}`],
    ];
    const [knee, hock, toe] = [JOINT[`shank${side}`], JOINT[`hock${side}`], JOINT[`toe${side}`]];
    out.push(
      egg(`arm${side}`, [s * 0.069, 0.375, 0.14], [0.034, 0.095, 0.058], 0.04, -0.45),
      rod(`arm${side}`, [s * 0.075, 0.33, 0.125], elbow, 0.036, 0.031, 0.03),
      rod(`fore${side}`, elbow, wrist, 0.0295, 0.0205, 0.012),
      // Feathers down the back of the foreleg.
      rod(`fore${side}`, [s * 0.078, 0.262, 0.076], [s * 0.08, 0.15, 0.1], 0.017, 0.008, 0.02),
      rod(`pastern${side}`, wrist, [paw[0], paw[1] + 0.006, paw[2]], 0.0205, 0.0205, 0.01),
      egg(`paw${side}`, [paw[0], 0.0205, paw[2] + 0.021], [0.0275, 0.0205, 0.037], 0.012),
      egg(`thigh${side}`, [s * 0.067, 0.372, -0.245], [0.042, 0.112, 0.082], 0.045, 0.35),
      // The breeches.
      egg(`thigh${side}`, [s * 0.05, 0.325, -0.325], [0.036, 0.115, 0.052], 0.045, 0.15),
      rod(`shank${side}`, knee, hock, 0.044, 0.021, 0.022),
      rod(`hock${side}`, hock, [toe[0], toe[1] + 0.006, toe[2]], 0.0205, 0.0195, 0.01),
      egg(`toe${side}`, [toe[0], 0.0195, toe[2] + 0.018], [0.0255, 0.0195, 0.035], 0.012)
    );
  }
  const girth = [0.03, 0.043, 0.051, 0.045, 0.01];
  for (let i = 0; i < 4; i += 1) {
    const name = `tail${i + 1}` as CollieBone;
    const [, y, z] = JOINT[name];
    out.push(
      rod(
        name,
        [0, y, z],
        [0, y, z - TAIL_LINK * (i === 3 ? 1.12 : 1)],
        girth[i],
        girth[i + 1],
        0.02
      )
    );
  }
  return out;
}

const H = JOINT.head;
const onHead = (x: number, y: number, z: number): V3 => [H[0] + x, H[1] + y, H[2] + z];
const EYE = { x: 0.0305, y: 0.0295, z: 0.0975, r: 0.0112 } as const;
function headShapes(): Shape[] {
  const at = (c: V3, r: V3, k: number, lean = 0) => egg('head', onHead(...c), r, k, lean);
  const out: Shape[] = [
    // Skull, brow, the long muzzle and the jaw under it.
    at([0, 0.029, 0.045], [0.054, 0.05, 0.066], 0),
    at([0, 0.048, 0.076], [0.036, 0.022, 0.032], 0.02, 0.35),
    rod('head', onHead(0, 0.014, 0.095), onHead(0, -0.004, 0.178), 0.0305, 0.0175, 0.024),
    rod('head', onHead(0, -0.017, 0.075), onHead(0, -0.0245, 0.16), 0.024, 0.0125, 0.014),
    // The throat's fur, down to the ruff.
    at([0, -0.03, 0.02], [0.05, 0.055, 0.055], 0.04),
  ];
  for (const [, s] of BOTH) {
    out.push(
      at([s * 0.03, -0.002, 0.052], [0.031, 0.036, 0.045], 0.025),
      at([s * 0.0115, -0.009, 0.158], [0.0125, 0.0125, 0.022], 0.01)
    );
  }
  return out;
}

function skinOf(
  shapes: readonly Shape[],
  comb: (x: number, y: number, z: number) => number
): Field {
  return (x, y, z) => {
    let d = 1;
    for (const { field, k } of shapes) {
      const e = field(x, y, z);
      const near = k - Math.abs(d - e);
      if (e < d) d = e;
      if (near > 0) d -= (near * near * 0.25) / k;
    }
    return d > 0.04 || d < -0.04 ? d : d + comb(x, y, z);
  };
}
/** Locks lying back and down the body; short and flat on the legs. */
const coatComb = (x: number, y: number, z: number) => {
  const long = smoothstep(y, 0.2, 0.34);
  const s = Math.abs(x);
  const lock =
    Math.sin(y * 118 + z * 30 + 2.4 * Math.sin(z * 23 + s * 40)) * 0.6 +
    Math.sin(y * 71 - z * 57 + s * 70 + 2 * Math.sin(y * 30)) * 0.4;
  return lock * 0.0024 * long;
};
const headComb = (x: number, y: number, z: number) =>
  0.0011 * Math.sin((z - H[2]) * 130 + Math.abs(x) * 160 + y * 90) * (1 - smoothstep(z, 0.36, 0.4));

const BLACK = new THREE.Color('#1d1b1d');
const SHEEN = new THREE.Color('#3a332f');
const WHITE = new THREE.Color('#f1ebdf');
const CREAM = new THREE.Color('#cdbfa8');
const TAN = new THREE.Color('#7d5536');
const NOSE = new THREE.Color('#0d0c0e');
const PAD = new THREE.Color('#2a2527');

/** Black over white: how much white there is at a place of the standing dog. */
function whiteAt(x: number, y: number, z: number): number {
  const s = Math.abs(x);
  const torn = 0.012 * Math.sin(y * 70 + s * 60) + 0.009 * Math.sin(z * 95 - y * 40 + s * 30);
  const edge = (d: number, soft = 0.012) => smoothstep(d + torn, -soft, soft);
  // Down the neck: a white collar, open to the bib in front.
  const down = (0.64 - y) * 0.76 + (0.325 - z) * 0.65;
  const collar = Math.min(edge(down - 0.052), edge(0.142 - down));
  const bib = Math.min(edge(z - 0.1 - (y - 0.3) * 0.45), edge(0.6 - y));
  const brisket = Math.min(edge(0.31 - y), edge(z + 0.02));
  const fore = z > 0.03 && y < 0.34 ? edge(0.285 - y) : 0;
  const hind = z < -0.1 && y < 0.3 ? edge(0.125 - y) : 0;
  const tail = z < -0.45 ? edge(-(z + 0.655) - 0.2 * Math.abs(y - 0.455)) : 0;
  return Math.max(collar, bib, brisket, fore, hind, tail);
}
function paintCoat(x: number, y: number, z: number, out: THREE.Color) {
  const streak = 0.5 + 0.5 * Math.sin(y * 170 + z * 60 + 3 * Math.sin(z * 37 + x * 50));
  const white = whiteAt(x, y, z);
  // The sun has browned the long hair of the flanks and breeches.
  const tan = 0.22 * streak + 0.3 * smoothstep(0.44 - y, 0, 0.16) * smoothstep(y, 0.2, 0.3);
  out.copy(BLACK).lerp(SHEEN, tan);
  _white.copy(WHITE).lerp(CREAM, 0.35 * streak + 0.4 * smoothstep(0.1 - y, 0, 0.1));
  return out.lerp(_white, white);
}
const _white = new THREE.Color();
function paintHead(x: number, y: number, z: number, out: THREE.Color) {
  const [s, h, f] = [Math.abs(x), y - H[1], z - H[2]];
  const torn = 0.003 * Math.sin(h * 260 + s * 200) + 0.003 * Math.sin(f * 190);
  const edge = (d: number, soft = 0.0035) => smoothstep(d + torn, -soft, soft);
  // The blaze runs up between the eyes and widens over the muzzle.
  const blaze = Math.min(edge(0.0045 + 0.034 * smoothstep(f, 0.1, 0.14) - s), edge(f - 0.03));
  const muzzle = Math.min(edge(f - 0.118 + h * 0.25), edge(0.05 - s));
  const jaw = Math.min(edge(-0.02 - h), edge(0.2 - f));
  const throat = edge(-0.033 - h - f * 0.1);
  const white = Math.max(blaze, muzzle, jaw, throat);
  const streak = 0.5 + 0.5 * Math.sin(f * 210 + h * 120 + s * 90);
  out.copy(BLACK).lerp(SHEEN, 0.2 * streak);
  _white.copy(WHITE).lerp(CREAM, 0.22 * streak);
  out.lerp(_white, white);
  // Tan over the eyes and on the cheek, which lets the eyes read in a black face.
  const brow =
    1 - smoothstep(Math.hypot((s - 0.027) * 0.9, h - 0.0475, (f - 0.093) * 0.6), 0.006, 0.0115);
  const cheek = 1 - smoothstep(Math.hypot(s - 0.045, h + 0.012, (f - 0.08) * 0.7), 0.012, 0.026);
  out.lerp(TAN, Math.max(brow * 0.75, cheek * 0.4) * (1 - white));
  // Lips, and the line where they meet.
  const lip = 1 - smoothstep(Math.abs(h + 0.0185 + (f - 0.12) * 0.08), 0.0012, 0.0034);
  if (f > 0.075 && s > 0.004) out.lerp(PAD, 0.8 * lip);
  return out;
}

interface Skin {
  position: number[];
  normal: number[];
  color: number[];
  skinIndex: number[];
  skinWeight: number[];
  index: number[];
}
const emptySkin = (): Skin => ({
  position: [],
  normal: [],
  color: [],
  skinIndex: [],
  skinWeight: [],
  index: [],
});
/** A finished piece that moves with one bone, in standing metres. */
function addRigid(into: Skin, g: THREE.BufferGeometry, bone: CollieBone, colour?: THREE.Color) {
  const first = into.position.length / 3;
  const [p, n, c] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k));
  for (let v = 0; v < p.count; v += 1) {
    into.position.push(p.getX(v), p.getY(v), p.getZ(v));
    into.normal.push(n.getX(v), n.getY(v), n.getZ(v));
    if (colour) into.color.push(colour.r, colour.g, colour.b);
    else into.color.push(c.getX(v), c.getY(v), c.getZ(v));
    into.skinIndex.push(BONE[bone], 0, 0, 0);
    into.skinWeight.push(1, 0, 0, 0);
  }
  const { index } = g;
  for (let i = 0; i < (index?.count ?? p.count); i += 1)
    into.index.push(first + (index ? index.getX(i) : i));
  g.dispose();
}

/** A pricked ear whose tip tips over: a cupped leaf, dark behind, grey-pink inside. */
function ear(side: 1 | -1, fine: boolean): THREE.BufferGeometry {
  const [columns, rows] = fine ? [6, 9] : [2, 4];
  const position: number[] = [],
    color: number[] = [],
    index: number[] = [];
  const [jx, jy, jz] = JOINT[side > 0 ? 'earL' : 'earR'];
  const turn = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(-0.12, side * 0.55, side * -0.3, 'YXZ')
  );
  const p = new THREE.Vector3(),
    c = new THREE.Color();
  const inside = new THREE.Color('#6a5550');
  for (const back of [0, 1])
    for (let r = 0; r <= rows; r += 1)
      for (let k = 0; k <= columns; k += 1) {
        const v = r / rows,
          s = (k / columns) * 2 - 1;
        const half = 0.031 * (1 - v ** 1.5) ** 0.8 * (1 - 0.12 * v) + 0.0008;
        // Up to two thirds of its height, then over and forward.
        const over = Math.max(0, v - 0.6) / 0.4;
        const rise = (0.049 * Math.min(v, 0.6)) / 0.6 + 0.017 * Math.sin(over * 1.75);
        const forward = 0.021 * (1 - Math.cos(over * 1.75)) + 0.004 * v;
        const cup = (1 - s * s) * 0.016 * (1 - 0.6 * v);
        const thick = back ? 0.0034 * (1 - s ** 4) * (1 - 0.5 * v) + 0.0006 : 0;
        p.set(s * half, rise - 0.014, forward - cup - thick * (1 - over * 0.4)).applyMatrix4(turn);
        if (back && over > 0) p.y += thick * over;
        position.push(p.x + jx, p.y + jy, p.z + jz);
        const rim = Math.max(smoothstep(Math.abs(s), 0.6, 0.95), smoothstep(v, 0.72, 0.9));
        if (back) c.copy(BLACK).lerp(SHEEN, 0.35 * (1 - v));
        else c.copy(inside).lerp(BLACK, 0.25 + 0.75 * rim);
        color.push(c.r, c.g, c.b);
        if (r === rows || k === columns) continue;
        const a = back * (rows + 1) * (columns + 1) + r * (columns + 1) + k,
          b = a + columns + 1;
        if (back) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const ball = (c: V3, r: V3, detail: number) => {
  const g = new THREE.SphereGeometry(1, 8 * detail, 5 * detail);
  return g.scale(...r).translate(...onHead(...c));
};
function face(into: Skin, fine: boolean) {
  const n = fine ? 1 : 0.75;
  addRigid(into, ball([0, 0.0005, 0.1905], [0.0118, 0.0098, 0.0095], n), 'head', NOSE);
  for (const [, s] of BOTH) {
    const { x, y, z, r } = EYE;
    const [rim, iris, shine] = ['#0b0a0b', '#6b4220', '#ffffff'].map((h) => new THREE.Color(h));
    addRigid(into, ball([s * x, y, z], [r * 1.14, r * 0.98, r], n), 'head', rim);
    if (!fine) continue;
    addRigid(
      into,
      ball([s * (x + 0.0028), y + 0.0004, z + 0.0034], [r * 0.74, r * 0.72, r * 0.78], n),
      'head',
      iris
    );
    addRigid(
      into,
      ball([s * (x + 0.0045), y + 0.0004, z + 0.0062], [r * 0.4, r * 0.42, r * 0.6], n),
      'head',
      rim
    );
    addRigid(
      into,
      ball([s * (x + 0.0032), y + 0.0045, z + 0.0089], [0.0017, 0.0017, 0.0017], 0.75),
      'head',
      shine
    );
  }
}

/** Steps from one bone to another through the skeleton. */
const APART = (() => {
  const n = COLLIE_BONES.length;
  const apart = new Uint8Array(n * n).fill(20);
  COLLIE_BONES.forEach((name, i) => {
    apart[i * n + i] = 0;
    const parent = PARENT[name];
    if (parent) apart[i * n + BONE[parent]] = apart[BONE[parent] * n + i] = 1;
  });
  for (let k = 0; k < n; k += 1)
    for (let i = 0; i < n; i += 1)
      for (let j = 0; j < n; j += 1)
        apart[i * n + j] = Math.min(apart[i * n + j], apart[i * n + k] + apart[k * n + j]);
  return apart;
})();

type Channel = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
/**
 * Loose ends of the coat, where it is long enough to have any: bib, belly, breeches,
 * feathers and tail. Each is one thin wedge lying back along the hair.
 */
function hairEnds(p: Channel, n: Channel) {
  const ends: { v: number; corners: V3[] }[] = [];
  const [at, out, lie, wide] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (let v = 0; v < p.count; v += 1) {
    at.fromBufferAttribute(p, v);
    out.fromBufferAttribute(n, v);
    const { x, y, z } = at;
    const luck = (n1: number) => {
      const q = Math.sin(v * 12.9898 + n1 * 78.233) * 43758.5453;
      return q - Math.floor(q);
    };
    const tail = z < -0.42;
    const bib = z > 0.1 && z < 0.32 && y > 0.29 && y < 0.6;
    const belly = y > 0.24 && y < 0.37 && z < 0.12 && z > -0.2 && out.y < 0.1;
    const breeches = z < -0.27 && z > -0.42 && y > 0.2 && y < 0.47 && out.z < 0.2;
    const feather = z > 0.03 && y > 0.13 && y < 0.28 && out.z < -0.35;
    const flank = y > 0.37 && z < 0.12 && z > -0.36;
    const share = tail
      ? 0.6
      : bib
        ? 0.5
        : belly || breeches
          ? 0.62
          : feather
            ? 0.7
            : flank
              ? 0.16
              : 0;
    if (luck(1) > share) continue;
    const long =
      (tail ? 0.05 : bib || breeches ? 0.043 : belly ? 0.036 : 0.028) * (0.6 + 0.7 * luck(2));
    // Down and back, bent to the skin, its end standing a little off it.
    if (tail) lie.set(0, -0.25, -1);
    else lie.set(x * 1.5, -1, bib ? -0.15 : -0.55);
    lie.addScaledVector(out, -lie.dot(out)).normalize();
    wide.crossVectors(out, lie).multiplyScalar(0.0065 + 0.004 * luck(3));
    lie.multiplyScalar(long).addScaledVector(out, long * (0.12 + 0.2 * luck(4)));
    lie.addScaledVector(wide, 1.6 * (luck(5) - 0.5));
    at.addScaledVector(out, -0.002);
    ends.push({
      v,
      corners: [
        [at.x - wide.x, at.y - wide.y, at.z - wide.z],
        [at.x + wide.x, at.y + wide.y, at.z + wide.z],
        [at.x + lie.x, at.y + lie.y, at.z + lie.z],
      ],
    });
  }
  return ends;
}

/** Hangs a soft piece on the bones: by the shapes it was made of, eased along the skin. */
function addSoft(
  into: Skin,
  g: THREE.BufferGeometry,
  shapes: readonly Shape[],
  ease: number,
  locks: boolean
) {
  const N = COLLIE_BONES.length;
  const [p, n, c] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k));
  const index = g.index!;
  let weight = new Float32Array(p.count * N);
  const reach = new Float32Array(N);
  for (let v = 0; v < p.count; v += 1) {
    reach.fill(1);
    let best = shapes[0].bone;
    for (const s of shapes) {
      const d = Math.max(0, s.field(p.getX(v), p.getY(v), p.getZ(v)));
      if (d < reach[s.bone]) reach[s.bone] = d;
      if (reach[s.bone] < reach[best]) best = s.bone;
    }
    let sum = 0;
    for (let b = 0; b < N; b += 1) {
      const w = APART[best * N + b] > 2 ? 0 : (0.008 / (reach[b] + 0.008)) ** 3;
      weight[v * N + b] = w;
      sum += w;
    }
    for (let b = 0; b < N; b += 1) weight[v * N + b] /= sum;
  }
  for (let pass = 0; pass < ease; pass += 1) {
    const next = Float32Array.from(weight);
    const heads = new Uint16Array(p.count).fill(1);
    for (let t = 0; t < index.count; t += 3)
      for (let e = 0; e < 3; e += 1) {
        const a = index.getX(t + e),
          b = index.getX(t + ((e + 1) % 3));
        heads[a] += 1;
        for (let k = 0; k < N; k += 1) next[a * N + k] += weight[b * N + k];
      }
    for (let v = 0; v < p.count; v += 1) for (let k = 0; k < N; k += 1) next[v * N + k] /= heads[v];
    weight = next;
  }
  const first = into.position.length / 3;
  const ends = locks ? hairEnds(p, n) : [];
  const own = Array.from({ length: N }, (_, b) => b);
  for (let v = 0; v < p.count; v += 1) {
    const at = v * N;
    own.sort((a, b) => weight[at + b] - weight[at + a]);
    const four = own.slice(0, 4);
    const sum = four.reduce((t, b) => t + weight[at + b], 0);
    into.skinIndex.push(...four);
    into.skinWeight.push(...four.map((b) => weight[at + b] / sum));
    into.position.push(p.getX(v), p.getY(v), p.getZ(v));
    into.normal.push(n.getX(v), n.getY(v), n.getZ(v));
    into.color.push(c.getX(v), c.getY(v), c.getZ(v));
  }
  for (let i = 0; i < index.count; i += 1) into.index.push(first + index.getX(i));
  // A lock keeps the colour, the light and the bones of the skin it grows from.
  for (const { v, corners } of ends) {
    const at = into.position.length / 3;
    const row = <T>(of: T[], size: number, i: number) => of.slice(i * size, i * size + size);
    for (const corner of corners) {
      into.position.push(...corner);
      into.normal.push(n.getX(v), n.getY(v), n.getZ(v));
      into.color.push(c.getX(v), c.getY(v), c.getZ(v));
      into.skinIndex.push(...row(into.skinIndex, 4, first + v));
      into.skinWeight.push(...row(into.skinWeight, 4, first + v));
    }
    into.index.push(at, at + 1, at + 2, at, at + 2, at + 1);
  }
  g.dispose();
}

export interface CollieCut {
  body: number;
  head: number;
  ease: number;
  locks: boolean;
}
export const NEAR_CUT: CollieCut = { body: 0.021, head: 0.0104, ease: 3, locks: true };
export const FAR_CUT: CollieCut = { body: 0.036, head: 0.022, ease: 1, locks: false };

/** The whole dog standing, skinned to `COLLIE_BONES`; it stops for breath between the pieces. */
export function* makingCollie(cut: CollieCut): Generator<void, THREE.BufferGeometry> {
  const into = emptySkin();
  const body = bodyShapes();
  const solid = softSolid(
    skinOf(body, coatComb),
    [-0.15, -0.012, -0.84],
    [0.15, 0.74, 0.42],
    cut.body,
    paintCoat
  );
  yield;
  addSoft(into, solid, body, cut.ease, cut.locks);
  yield;
  const head = headShapes();
  addRigid(
    into,
    softSolid(
      skinOf(head, headComb),
      onHead(-0.075, -0.1, -0.05),
      onHead(0.075, 0.095, 0.21),
      cut.head,
      paintHead
    ),
    'head'
  );
  const fine = cut.head < 0.015;
  addRigid(into, ear(1, fine), 'earL');
  addRigid(into, ear(-1, fine), 'earR');
  face(into, fine);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(into.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(into.normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(into.color, 3));
  g.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array((into.position.length / 3) * 2), 2)
  );
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(into.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(into.skinWeight, 4));
  g.setIndex(new THREE.Uint16BufferAttribute(into.index, 1));
  return g;
}
