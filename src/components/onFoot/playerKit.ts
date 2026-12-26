import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blend, capsule, mirrored, softSolid, type Field } from '../models/softSolid';

/**
 * The player's own body on foot (art entry H2): work boots, navy trousers, a
 * hi-vis vest, sleeves and leather gloves, the clothes `driverKit` puts on them
 * in a forklift's seat. Nobody in particular: no skin shows. A plainer figure
 * on the same bones, with a head and a hard hat, is for the sun's map alone.
 *
 * One skinned mesh, one draw. It stands at rest with its arms down, facing +z,
 * +x its left, soles on y 0. Every bone hangs straight from the root and turns
 * about its own joint, so whoever poses it sets places, not chains.
 */
const COLOURS = {
  leather: '#8c7650',
  worn: '#574732',
  knit: '#454a4f',
  sleeve: '#2b3e59',
  cuff: '#223349',
  band: '#b4b9ba',
  vest: '#b7c12e',
  flap: '#a3ac2a',
  edge: '#6d7422',
  trousers: '#2b3b57',
  boot: '#4a3526',
  sole: '#4a443d',
  welt: '#4a3b29',
  lace: '#a98a52',
  zip: '#2b2f31',
} as const;
const paint = (hex: string) => new THREE.Color(hex);
type P3 = readonly [number, number, number];

/**
 * Along each finger from its knuckle: how far across the hand, how far below
 * the wrist, its girth and length, and how far it leans out by its tip.
 */
const FINGERS = [
  { z: 0.0305, down: 0.0935, r: 0.0108, long: 0.08, splay: 0.004 },
  { z: 0.0102, down: 0.097, r: 0.0113, long: 0.089, splay: 0.001 },
  { z: -0.0102, down: 0.093, r: 0.0108, long: 0.083, splay: -0.002 },
  { z: -0.0295, down: 0.0845, r: 0.0097, long: 0.066, splay: -0.006 },
] as const;
/** The shares of a finger's length at which its three joints are. */
const KNUCKLES = [0, 0.47, 0.76] as const;
const WRIST = [0.225, 0.894, 0] as const;
const onFinger = (finger: number, along: number): P3 => {
  const { z, down, long, splay } = FINGERS[finger];
  return [WRIST[0] - 0.002, WRIST[1] - down - long * along, z + splay * along];
};
/** The thumb's three joints and its end, from the wrist. */
const THUMB: readonly P3[] = [
  [-0.006, -0.03, 0.02],
  [-0.012, -0.064, 0.0455],
  [-0.017, -0.094, 0.058],
  [-0.02, -0.116, 0.0635],
].map(([x, y, z]): P3 => [WRIST[0] + x, WRIST[1] + y, WRIST[2] + z]);

/** Where the left side's joints are at rest, metres. The right side's are across. */
export const JOINTS = {
  pelvis: [0, 0.98, 0],
  chest: [0, 1.24, 0],
  eye: [0, 1.7, 0.1],
  thigh: [0.092, 0.93, 0],
  shin: [0.092, 0.5, 0.006],
  foot: [0.092, 0.09, 0],
  toe: [0.095, 0.03, 0.115],
  upper: [0.186, 1.405, -0.008],
  fore: [0.215, 1.142, -0.01],
  hand: WRIST,
} as const satisfies Record<string, P3>;

const LIMB = ['thigh', 'shin', 'foot', 'toe', 'upper', 'fore', 'hand'] as const;
export type LimbBone = (typeof LIMB)[number];
/** Below the hand: the thumb's three joints, then three for each finger from the first to the little one. */
export const DIGITS: readonly P3[] = [
  ...THUMB.slice(0, 3),
  ...FINGERS.flatMap((_, finger) => KNUCKLES.map((along) => onFinger(finger, along))),
];
const LEFT: readonly P3[] = [...LIMB.map((name) => JOINTS[name]), ...DIGITS];
export const BONES: readonly P3[] = [
  JOINTS.pelvis,
  JOINTS.chest,
  JOINTS.eye,
  ...LEFT,
  ...LEFT.map(([x, y, z]): P3 => [-x, y, z]),
];
export const PELVIS = 0;
export const CHEST = 1;
export const HEAD = 2;
export const boneOf = (name: LimbBone, side: 0 | 1): number =>
  3 + LIMB.indexOf(name) + side * LEFT.length;
export const digitBone = (digit: number, side: 0 | 1): number =>
  3 + LIMB.length + digit + side * LEFT.length;
const left = (name: LimbBone) => boneOf(name, 0);

const { smoothstep } = THREE.MathUtils;
/** Two bones and the share of the second. */
type Hold = readonly [first: number, second: number, share: number];
type Weigh = (x: number, y: number, z: number) => Hold;

/** Binds a piece to its bones; the right side's copy to the other set. */
function bind(piece: THREE.BufferGeometry, weigh: Weigh, across = false): THREE.BufferGeometry {
  const at = piece.getAttribute('position');
  const bones = new Uint16Array(at.count * 4);
  const shares = new Float32Array(at.count * 4);
  const other = (bone: number) => (across && bone > HEAD ? bone + LEFT.length : bone);
  for (let i = 0; i < at.count; i += 1) {
    const x = at.getX(i) * (across ? -1 : 1);
    const [first, second, share] = weigh(x, at.getY(i), at.getZ(i));
    bones[i * 4] = other(first);
    bones[i * 4 + 1] = other(second);
    shares[i * 4] = 1 - share;
    shares[i * 4 + 1] = share;
  }
  piece.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  piece.setAttribute('skinWeight', new THREE.BufferAttribute(shares, 4));
  return piece;
}
/** A left piece and its mirror image. */
const pair = (piece: THREE.BufferGeometry, weigh: Weigh): THREE.BufferGeometry[] => {
  const other = mirrored(piece);
  return [bind(piece, weigh), bind(other, weigh, true)];
};
const only =
  (bone: number): Weigh =>
  () => [bone, bone, 0];

/** Paints a plain three.js shape one colour, to go with the solids. */
function painted(shape: THREE.BufferGeometry, hex: string, lit = 1): THREE.BufferGeometry {
  const colour = paint(hex).multiplyScalar(lit);
  const count = shape.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colour.toArray(colours, i * 3);
  shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  shape.deleteAttribute('uv');
  if (shape.index) return shape;
  shape.setIndex([...Array(count).keys()]);
  return shape;
}
/** A round cord through some points. */
const cord = (points: readonly P3[], radius: number, hex: string, lit = 1, fine = 4) =>
  painted(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
      points.length * fine,
      radius,
      6,
      false
    ),
    hex,
    lit
  );

/** The outermost place on a solid along a ray from inside it. */
function surface(field: Field, from: P3, way: P3, reach = 0.24): P3 {
  let [low, high] = [0, reach];
  const at = (t: number): P3 => [from[0] + way[0] * t, from[1] + way[1] * t, from[2] + way[2] * t];
  for (let i = 0; i < 18; i += 1) {
    const middle = (low + high) / 2;
    if (field(...at(middle)) < 0) low = middle;
    else high = middle;
  }
  return at(low);
}
/** A strip of tape sewn on: rows of points across it, each lying on the cloth. */
function tape(rows: readonly (readonly P3[])[], hex: string): THREE.BufferGeometry {
  const across = rows[0].length;
  const index: number[] = [];
  for (let i = 0; i + 1 < rows.length; i += 1)
    for (let j = 0; j + 1 < across; j += 1) {
      const a = i * across + j;
      index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
    }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  strip.setIndex(index);
  strip.computeVertexNormals();
  return painted(strip, hex);
}
/** A band sewn round a limb or the trunk. */
const hoop = (
  field: Field,
  [cx, cy, cz]: P3,
  wide: number,
  hex: string,
  sides = 26,
  proud = 0.0022
): THREE.BufferGeometry =>
  tape(
    Array.from({ length: sides + 1 }, (_, i) => {
      const a = (-i / sides) * Math.PI * 2;
      const way: P3 = [Math.cos(a), 0, Math.sin(a)];
      return [-0.5, -0.17, 0.17, 0.5].map((v): P3 => {
        const [x, y, z] = surface(field, [cx, cy + v * wide, cz], way);
        return [x + way[0] * proud, y, z + way[2] * proud];
      });
    }),
    hex
  );
/** A strip running up the front (`facing` 1) or the back (-1). */
const stripe = (
  field: Field,
  at: (t: number) => readonly [x: number, y: number],
  wide: number,
  facing: 1 | -1,
  hex: string,
  count = 22,
  proud = 0.0024
): THREE.BufferGeometry =>
  tape(
    Array.from({ length: count + 1 }, (_, i) => {
      const [x, y] = at(i / count);
      return [-0.5, 0, 0.5].map((v): P3 => {
        const [px, py, pz] = surface(field, [x - v * wide * facing, y, -0.01], [0, 0, facing]);
        return [px, py, pz + facing * proud];
      });
    }),
    hex
  );

/** Cloth in folds: narrow ridges with slack between them, -0.4 to 0.6. */
const crease = (t: number) => (0.5 + 0.5 * Math.sin(t)) ** 3 - 0.4;

/** `solid` with folds laid on it; away from its surface, where they don't matter, they aren't asked. */
const folded =
  (solid: Field, folds: Field): Field =>
  (x, y, z) => {
    const d = solid(x, y, z);
    return d > 0.03 || d < -0.03 ? d : d - folds(x, y, z);
  };

const round = (d: number, e: number, k: number) => {
  // The larger of two distances, its edge rounded by `k`.
  const near = Math.max(0, k - Math.abs(d - e));
  return Math.max(d, e) + (near * near * 0.25) / k;
};

function buildBoot(): THREE.BufferGeometry[] {
  const [ax, , az] = JOINTS.foot;
  /** The last: a heel, a waist, and a broad round toe. */
  const upper = blend(
    0.028,
    capsule([ax, 0.2, az - 0.008], [ax, 0.085, az - 0.012], 0.052, 0.046),
    capsule([ax, 0.05, az - 0.034], [ax, 0.06, az + 0.02], 0.037, 0.041),
    capsule([ax, 0.074, az + 0.015], [ax + 0.004, 0.05, az + 0.1], 0.042, 0.04),
    capsule([ax + 0.003, 0.047, az + 0.1], [ax + 0.008, 0.043, az + 0.158], 0.045, 0.04)
  );
  /** The sole's outline from above: the same foot, a finger's breadth wider. */
  const plan = blend(
    0.03,
    capsule([ax, 0, az - 0.034], [ax, 0, az + 0.012], 0.043, 0.041),
    capsule([ax, 0, az + 0.012], [ax + 0.004, 0, az + 0.1], 0.04, 0.05),
    capsule([ax + 0.004, 0, az + 0.1], [ax + 0.009, 0, az + 0.156], 0.05, 0.046)
  );
  const sole: Field = (x, y, z) => {
    // Lifted a little at the toe, and cut away under the waist.
    const spring = 0.012 * smoothstep(z, az + 0.11, az + 0.21);
    const waist = 0.009 * Math.max(0, 1 - Math.abs(z - (az + 0.035)) / 0.022);
    const [low, high] = [spring + waist, 0.031 + spring];
    return round(plan(x, 0, z), Math.abs(y - (low + high) / 2) - (high - low) / 2, 0.007);
  };
  const field: Field = (x, y, z) => {
    const cap = z > az + 0.118 ? 0.0022 : 0;
    return Math.min(round(upper(x, y, z) - cap, 0.02 - y, 0.004), sole(x, y, z));
  };
  const [boot, rubber] = [COLOURS.boot, COLOURS.sole].map(paint);
  const foot = softSolid(
    field,
    [0.028, -0.012, az - 0.09],
    [0.166, 0.186, az + 0.22],
    0.0103,
    (x, y, z, out) => {
      const spring = 0.012 * smoothstep(z, az + 0.11, az + 0.21);
      if (y < 0.0275 + spring) out.copy(rubber).multiplyScalar(y < 0.004 + spring ? 0.5 : 0.92);
      else {
        // Scuffed pale on the toe, creased where the foot bends.
        const scuff =
          smoothstep(z, az + 0.13, az + 0.2) * (0.5 + 0.5 * Math.sin(x * 210 + y * 160));
        const crease = Math.sin(z * 330) * Math.exp(-(((z - az - 0.088) / 0.02) ** 2));
        const seam = Math.abs(z - az - 0.118) < 0.0035 ? 0.55 : 1;
        out.copy(boot).multiplyScalar((1.12 + 0.5 * scuff + 0.22 * crease) * seam);
      }
    }
  );
  /** The height of the leather at a place on the instep. */
  const instep = (x: number, z: number) => {
    let [low, high] = [0.05, 0.19];
    for (let i = 0; i < 18; i += 1) {
      const y = (low + high) / 2;
      if (upper(x, y, z) < 0) low = y;
      else high = y;
    }
    return low;
  };
  const eyelet = (side: number, z: number): P3 => [
    ax + side * 0.0165,
    instep(ax + side * 0.0165, z) + 0.0016,
    z,
  ];
  const over = (z: number): P3 => [ax, instep(ax, z) + 0.0042, z];
  const parts = [foot];
  const rows = [0.095, 0.08, 0.065].map((z) => az + z);
  rows.forEach((z, row) => {
    const next = rows[row + 1] ?? z - 0.013;
    for (const side of [-1, 1])
      parts.push(
        cord([eyelet(side, z), over((z + next) / 2), eyelet(-side, next)], 0.0023, COLOURS.lace)
      );
  });
  // The welt: a stitched line where the leather meets the sole.
  const middle: P3 = [ax + 0.003, 0, az + 0.05];
  parts.push(
    cord(
      Array.from({ length: 41 }, (_, i): P3 => {
        const a = (i / 40) * Math.PI * 2;
        const [x, , z] = surface(plan, middle, [Math.sin(a), 0, Math.cos(a)]);
        return [x, 0.0325 + 0.012 * smoothstep(z, az + 0.11, az + 0.21), z];
      }),
      0.0032,
      COLOURS.welt,
      1,
      2
    )
  );
  const [footBone, toeBone] = [left('foot'), left('toe')];
  const weigh: Weigh = (_x, _y, z) => [footBone, toeBone, smoothstep(z, az + 0.088, az + 0.128)];
  return pair(join(parts), weigh);
}

function buildLeg(): THREE.BufferGeometry[] {
  const { thigh, shin, foot } = JOINTS;
  const inside = blend(
    0.05,
    capsule([thigh[0] - 0.004, thigh[1] - 0.02, thigh[2] - 0.008], shin, 0.086, 0.063),
    capsule(shin, [foot[0], 0.13, foot[2] - 0.004], 0.063, 0.063)
  );
  /** Creases behind the knee and at the lap, and the cloth breaking over the boot. */
  const folds = (x: number, y: number, z: number) => {
    const around = Math.atan2(z - 0.002, x - shin[0]);
    const knee = Math.exp(-(((y - 0.5) / 0.08) ** 2));
    const broken = Math.exp(-(((y - 0.15) / 0.062) ** 2));
    const lap = Math.exp(-(((y - 0.82) / 0.09) ** 2));
    return (
      0.0058 * knee * crease(y * 78 + Math.sin(around + 0.7) * 2.6) +
      0.0062 * broken * Math.sin(y * 142 + Math.cos(around - 0.4) * 2.6) +
      0.0048 * lap * crease(y * 62 + Math.sin(around - 0.5) * 3) +
      0.0022 * Math.sin(y * 21 + around * 2)
    );
  };
  const creased = folded(inside, folds);
  const cloth: Field = (x, y, z) => round(creased(x, y, z), Math.max(0.098 - y, y - 0.985), 0.008);
  const navy = paint(COLOURS.trousers);
  const leg = softSolid(
    cloth,
    [-0.02, 0.086, -0.13],
    [0.21, 1.0, 0.125],
    0.0152,
    (x, y, z, out) => {
      // The side seam, and the folds' own light and dark.
      const seam = Math.abs(z + 0.004) < 0.006 && x > 0.11 ? 0.72 : 1;
      out.copy(navy).multiplyScalar(seam * (1.04 + folds(x, y, z) * 58));
      if (y < 0.112) out.multiplyScalar(0.7);
    }
  );
  const [thighBone, shinBone] = [left('thigh'), left('shin')];
  const taped = join([leg, hoop(cloth, [shin[0], 0.31, 0], 0.052, COLOURS.band)]);
  return pair(taped, (_x, y) =>
    y > 0.7
      ? [thighBone, PELVIS, smoothstep(y, 0.86, 0.97)]
      : [shinBone, thighBone, smoothstep(y, 0.44, 0.565)]
  );
}

function buildTrunk(): THREE.BufferGeometry[] {
  const seat = softSolid(
    blend(
      0.06,
      capsule([0.05, 0.93, -0.016], [-0.05, 0.93, -0.016], 0.09),
      capsule([0.045, 1.0, -0.012], [-0.045, 1.0, -0.012], 0.076)
    ),
    [-0.2, 0.8, -0.15],
    [0.2, 1.12, 0.13],
    0.019,
    (_x, _y, _z, out) => out.copy(paint(COLOURS.trousers))
  );
  const waistcoat = blend(
    0.09,
    capsule([0.084, 0.86, -0.008], [0.082, 1.27, -0.016], 0.108, 0.1),
    capsule([-0.084, 0.86, -0.008], [-0.082, 1.27, -0.016], 0.108, 0.1),
    capsule([0.115, 1.39, -0.012], [0, 1.418, -0.02], 0.07, 0.066),
    capsule([-0.115, 1.39, -0.012], [0, 1.418, -0.02], 0.07, 0.066)
  );
  /** It hangs in folds from the chest and drags a little to one side of the zip. */
  const slack = (x: number, y: number, z: number) => {
    const around = Math.atan2(x, z + 0.012);
    const hangs = 1 - smoothstep(y, 1.12, 1.34);
    return (
      0.0062 * hangs * crease(around * 7 + Math.sin(y * 11) * 1.3 + 0.8) +
      0.0036 * crease(y * 44 + Math.sin(around * 2 + 0.6) * 2.2) * (1 - smoothstep(y, 1.2, 1.4))
    );
  };
  const [vest, edge] = [COLOURS.vest, COLOURS.edge].map(paint);
  const slackCoat = folded(waistcoat, slack);
  /** Cut round the neck. */
  const NECK = { y: 1.475, z: -0.008, r: 0.066 };
  const coat = softSolid(
    (x, y, z) =>
      round(
        round(slackCoat(x, y, z), 0.88 - y, 0.01),
        NECK.r - Math.hypot(x, (y - NECK.y) * 0.5, z - NECK.z),
        0.014
      ),
    [-0.235, 0.862, -0.16],
    [0.235, 1.475, 0.15],
    0.0175,
    (x, y, z, out) => {
      if (y < 0.897) out.copy(edge);
      else out.copy(vest).multiplyScalar(0.97 + slack(x, y, z) * 40);
    }
  );
  const spine: Weigh = (_x, y) => [PELVIS, CHEST, smoothstep(y, 0.98, 1.22)];
  const taped = join([
    coat,
    hoop(slackCoat, [0, 1.0, 0], 0.05, COLOURS.band, 40),
    hoop(slackCoat, [0, 1.14, 0], 0.05, COLOURS.band, 40),
    ...[1, -1].flatMap((side) => [
      stripe(slackCoat, (t) => [side * 0.105, 1.165 + t * 0.245], 0.048, 1, COLOURS.band),
      stripe(slackCoat, (t) => [side * 0.105, 1.165 + t * 0.245], 0.048, -1, COLOURS.band),
    ]),
    stripe(slackCoat, (t) => [0, 0.895 + t * 0.43], 0.009, 1, COLOURS.zip, 30, 0.003),
    ...[1, -1].map((side) =>
      stripe(slackCoat, (t) => [side * 0.098, 1.046 + t * 0.042], 0.088, 1, COLOURS.flap, 6, 0.0042)
    ),
    cord(
      Array.from({ length: 33 }, (_, i): P3 => {
        const a = (i / 32) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * NECK.r, NECK.z + Math.cos(a) * NECK.r];
        const [, y] = surface(slackCoat, [x, 1.36, z], [0, 1, 0], 0.14);
        return [x, y - 0.002, z];
      }),
      0.006,
      COLOURS.edge,
      1,
      2
    ),
  ]);
  return [bind(seat, only(PELVIS)), bind(taped, spine)];
}

function buildSleeve(): THREE.BufferGeometry[] {
  const { upper, fore, hand } = JOINTS;
  const HEM = hand[1] + 0.012;
  const arm = blend(
    0.03,
    capsule([0.13, 1.402, -0.012], [upper[0] - 0.004, upper[1] - 0.014, upper[2]], 0.05, 0.055),
    capsule([upper[0], upper[1] - 0.02, upper[2]], fore, 0.054, 0.045),
    capsule(fore, [hand[0], hand[1] + 0.01, hand[2]], 0.0455, 0.0315)
  );
  const folds = (x: number, y: number, z: number) => {
    const around = Math.atan2(z - fore[2], x - fore[0]);
    const bend = Math.exp(-(((y - fore[1]) / 0.06) ** 2));
    const gathered = Math.exp(-(((y - HEM - 0.075) / 0.034) ** 2));
    // Deepest in the crook of the elbow, drawn flat over its point.
    const crook = 0.62 + 0.38 * Math.sin(around);
    return (
      0.0056 * bend * crook * crease(y * 104 + Math.sin(around + 2.2) * 2.4) +
      0.003 * gathered * crease(y * 150 + Math.sin(around * 2 + 1) * 1.7) +
      0.0034 * crease(y * 31 + around + Math.sin(around * 2) * 0.7) * (1 - 0.7 * gathered)
    );
  };
  /** Buttoned at the wrist: a band of double cloth, a little proud. */
  const cuffed = (y: number) => smoothstep(HEM + 0.05 - y, -0.0015, 0.0015);
  const cloths = folded(arm, (x, y, z) => {
    const band = cuffed(y);
    return folds(x, y, z) * (1 - band) + 0.0016 * band;
  });
  const [cloth, cuff] = [COLOURS.sleeve, COLOURS.cuff].map(paint);
  const sleeve = softSolid(
    (x, y, z) => round(cloths(x, y, z), HEM - y, 0.004),
    [0.075, 0.89, -0.078],
    [0.288, 1.5, 0.068],
    0.0102,
    (x, y, z, out) => {
      if (y < HEM + 0.003) out.copy(cuff).multiplyScalar(0.35);
      else if (cuffed(y) > 0.5) out.copy(cuff).multiplyScalar(y < HEM + 0.01 ? 0.8 : 1.1);
      else out.copy(cloth).multiplyScalar(1.02 + folds(x, y, z) * 62);
    }
  );
  const [upperBone, foreBone] = [left('upper'), left('fore')];
  const taped = join([
    sleeve,
    hoop(cloths, [0.2205, 1.03, -0.005], 0.038, COLOURS.band, 22, 0.0018),
  ]);
  return pair(taped, (x, y) =>
    y > 1.3
      ? [upperBone, CHEST, 1 - smoothstep(x, 0.115, 0.175)]
      : [foreBone, upperBone, smoothstep(y, fore[1] - 0.042, fore[1] + 0.042)]
  );
}

function buildGlove(): THREE.BufferGeometry[] {
  const [hx, hy] = WRIST;
  // The palm faces the leg (-x), the thumb is forward (+z).
  const fingers = FINGERS.map(({ r, long }, finger) =>
    blend(
      0.003,
      capsule(onFinger(finger, -0.07), onFinger(finger, KNUCKLES[1]), r * 1.06, r),
      capsule(onFinger(finger, KNUCKLES[1]), onFinger(finger, KNUCKLES[2]), r * 1.02, r * 0.96),
      capsule(onFinger(finger, KNUCKLES[2]), onFinger(finger, 1 - r / long), r * 0.98, r * 0.88)
    )
  );
  const back = FINGERS.map(({ z, down }) =>
    capsule([hx + 0.001, hy - down + 0.006, z], [hx + 0.002, hy - 0.024, z * 0.56], 0.0126, 0.0152)
  );
  const thumb = blend(
    0.004,
    capsule(THUMB[0], THUMB[1], 0.0165, 0.0136),
    capsule(THUMB[1], THUMB[2], 0.0136, 0.0121),
    capsule(THUMB[2], THUMB[3], 0.0121, 0.0101)
  );
  const palm = blend(
    0.012,
    ...back,
    capsule([hx, hy - 0.03, 0], [hx, hy + 0.036, 0], 0.0262, 0.0252),
    // The heel of the hand: the ball of the thumb, and the pad across from it.
    capsule([hx - 0.01, hy - 0.036, 0.013], [hx - 0.012, hy - 0.06, 0.025], 0.0155),
    capsule([hx - 0.009, hy - 0.034, -0.012], [hx - 0.009, hy - 0.07, -0.021], 0.0148)
  );
  // Fingers side by side stay four, not a mitten.
  const row: Field = (x, y, z) => {
    let d = fingers[0](x, y, z);
    for (let i = 1; i < 4; i += 1) d = Math.min(d, fingers[i](x, y, z));
    return d;
  };
  const hand = blend(0.006, blend(0.01, palm, thumb), row);
  const [leather, worn, knit] = [COLOURS.leather, COLOURS.worn, COLOURS.knit].map(paint);
  /** Which finger a place belongs to, and how far along it: below 0 is still the hand. */
  const nearest = (y: number, z: number) => {
    let finger = 0;
    let along = 0;
    let least = Infinity;
    for (let i = 0; i < 4; i += 1) {
      const { down, long, splay } = FINGERS[i];
      const t = (hy - down - y) / long;
      const off = Math.abs(z - FINGERS[i].z - splay * Math.max(0, t));
      if (off < least) [finger, along, least] = [i, t, off];
    }
    return [finger, along] as const;
  };
  const glove = softSolid(
    hand,
    [hx - 0.046, hy - 0.196, -0.052],
    [hx + 0.032, hy + 0.04, 0.082],
    0.0049,
    (x, y, z, out) => {
      // Its wristband: ribbed knit, bound where the leather begins.
      if (y > hy - 0.031) {
        const rib = 1 + 0.28 * Math.sin(Math.atan2(z, x - hx) * 26);
        out.copy(knit).multiplyScalar(y < hy - 0.0265 ? 0.5 : rib);
        return;
      }
      const [, along] = nearest(y, z);
      const onThumb = thumb(x, y, z) < 0.002;
      // Rubbed dark where it holds things: the palm side and the ends of the fingers.
      const holds =
        0.55 * smoothstep(hx - 0.004 - x, 0, 0.014) +
        0.5 * (onThumb ? smoothstep(z, 0.05, 0.066) : smoothstep(along, 0.62, 1));
      const hide = Math.sin(x * 310 + y * 190) * Math.sin(y * 270 - z * 230 + 1.3);
      out.copy(leather).lerp(worn, Math.min(1, Math.max(0, holds + 0.16 * hide)));
      // Dark in the hollows between fingers and in the creases over the joints.
      const hollow = Math.max(
        -1,
        Math.min(1, (hand(x + 0.004, y, z) + hand(x, y, z + 0.004)) / 0.008)
      );
      let bent = 1;
      if (!onThumb && x > hx)
        for (let i = 1; i < 3; i += 1)
          bent -= 0.16 * Math.exp(-(((along - KNUCKLES[i]) / 0.032) ** 2));
      out.multiplyScalar((0.94 + 0.16 * hollow) * bent);
    }
  );
  const [handBone, foreBone] = [left('hand'), left('fore')];
  const soft = 0.008;
  return pair(glove, (x, y, z) => {
    // Up in the sleeve it goes with the arm, so that a bent wrist stays covered.
    if (y > hy - 0.018) return [handBone, foreBone, smoothstep(y, hy - 0.016, hy + 0.012)];
    const toThumb = palm(x, y, z) - thumb(x, y, z);
    if (toThumb > -0.006 && row(x, y, z) > thumb(x, y, z)) {
      const [, second, third] = THUMB;
      if (y < (second[1] + third[1]) / 2)
        return [digitBone(1, 0), digitBone(2, 0), smoothstep(third[1] - y, -soft, soft)];
      if (y < second[1] + soft)
        return [digitBone(0, 0), digitBone(1, 0), smoothstep(second[1] - y, -soft, soft)];
      return [handBone, digitBone(0, 0), smoothstep(toThumb, -0.006, 0.008)];
    }
    const [finger, along] = nearest(y, z);
    const { long } = FINGERS[finger];
    const joint = (i: number) => smoothstep((along - KNUCKLES[i]) * long, -soft, soft);
    const bone = (i: number) => digitBone(3 + finger * 3 + i, 0);
    if (along < KNUCKLES[1] / 2) return [handBone, bone(0), joint(0)];
    if (along < (KNUCKLES[1] + KNUCKLES[2]) / 2) return [bone(0), bone(1), joint(1)];
    return [bone(1), bone(2), joint(2)];
  });
}

/**
 * What the sun's map is given instead of all that: one plain figure in loose
 * clothes and a hard hat, a twentieth of the triangles. It is never drawn in
 * the picture, so no part of it can come into the view.
 */
function buildShade(): THREE.BufferGeometry[] {
  const { thigh, shin, foot, upper, fore, hand } = JOINTS;
  const dark = paint('#808080');
  const plain = (field: Field, min: P3, max: P3) =>
    softSolid(field, min, max, 0.032, (_x, _y, _z, out) => out.copy(dark));
  const leg = plain(
    blend(
      0.04,
      capsule([thigh[0], thigh[1] - 0.03, -0.006], shin, 0.092, 0.082),
      capsule(shin, [foot[0], 0.1, 0], 0.08, 0.074),
      capsule([foot[0], 0.05, -0.03], [foot[0] + 0.006, 0.045, 0.15], 0.05, 0.046)
    ),
    [-0.05, -0.04, -0.15],
    [0.23, 1.06, 0.25]
  );
  const arm = plain(
    blend(
      0.03,
      capsule([0.12, 1.4, -0.01], [upper[0], upper[1] - 0.014, upper[2]], 0.056, 0.058),
      capsule([upper[0], upper[1] - 0.02, upper[2]], fore, 0.058, 0.052),
      capsule(fore, hand, 0.052, 0.042),
      capsule(hand, [hand[0], hand[1] - 0.12, 0], 0.044, 0.036)
    ),
    [0.0, 0.68, -0.12],
    [0.34, 1.52, 0.11]
  );
  const [, y, z] = JOINTS.eye;
  const trunk = plain(
    blend(
      0.07,
      capsule([0.05, 0.94, -0.014], [-0.05, 0.94, -0.014], 0.098),
      capsule([0.055, 1.02, -0.014], [0.07, 1.26, -0.016], 0.085, 0.094),
      capsule([-0.055, 1.02, -0.014], [-0.07, 1.26, -0.016], 0.085, 0.094),
      capsule([0.13, 1.4, -0.012], [-0.13, 1.4, -0.012], 0.072),
      // Sloping up to the neck, or the arms and the head stand apart in the shadow.
      capsule([0.12, 1.43, -0.012], [0.03, 1.51, 0], 0.056, 0.07),
      capsule([-0.12, 1.43, -0.012], [-0.03, 1.51, 0], 0.056, 0.07)
    ),
    [-0.28, 0.78, -0.19],
    [0.28, 1.65, 0.17]
  );
  const head = plain(
    (x, py, pz) =>
      Math.min(
        blend(
          0.03,
          capsule([0, y + 0.012, z - 0.088], [0, y - 0.09, z - 0.066], 0.112, 0.1),
          // Broad: the head goes ahead of the shoulders to look down, and a neck alone reads as a stalk.
          capsule([0, y - 0.1, z - 0.09], [0, y - 0.27, z - 0.112], 0.076, 0.11)
        )(x, py, pz),
        Math.max(Math.hypot(x, py - y - 0.02, pz - z + 0.075) - 0.138, y + 0.02 - py),
        Math.max(Math.hypot(x, pz - z + 0.06) - 0.156, Math.abs(py - y - 0.036) - 0.018)
      ),
    [-0.22, y - 0.46, z - 0.29],
    [0.22, y + 0.2, z + 0.17]
  );
  const [thighBone, shinBone, footBone] = [left('thigh'), left('shin'), left('foot')];
  const [upperBone, foreBone, handBone] = [left('upper'), left('fore'), left('hand')];
  return [
    ...pair(leg, (_x, at) => {
      if (at > 0.7) return [thighBone, PELVIS, smoothstep(at, 0.86, 0.97)];
      if (at < 0.25) return [footBone, shinBone, smoothstep(at, 0.08, 0.14)];
      return [shinBone, thighBone, smoothstep(at, 0.44, 0.565)];
    }),
    ...pair(arm, (x, at) => {
      if (at > 1.3) return [upperBone, CHEST, 1 - smoothstep(x, 0.115, 0.175)];
      if (at < 0.98) return [handBone, foreBone, smoothstep(at, 0.88, 0.91)];
      return [foreBone, upperBone, smoothstep(at, fore[1] - 0.042, fore[1] + 0.042)];
    }),
    bind(trunk, (_x, at) => [PELVIS, CHEST, smoothstep(at, 0.98, 1.22)]),
    bind(head, (_x, at) => [HEAD, CHEST, 1 - smoothstep(at, y - 0.24, y - 0.12)]),
  ];
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const whole = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!whole) throw new Error('Could not build the player');
  return whole;
}

export interface PlayerKit {
  body: THREE.BufferGeometry;
  /** Corners of `body`'s index the picture draws; the rest, after them, are the sun map's figure. */
  seen: number;
  cloth: THREE.MeshStandardMaterial;
}
let kit: PlayerKit | null = null;

function* build(): Generator<void, PlayerKit> {
  const parts: THREE.BufferGeometry[] = [];
  for (const piece of [buildBoot, buildLeg, buildTrunk, buildSleeve, buildGlove]) {
    parts.push(...piece());
    yield;
  }
  const seen = parts.reduce((corners, part) => corners + part.index!.count, 0);
  const body = join([...parts, ...buildShade()]);
  body.setDrawRange(0, seen);
  body.computeBoundingSphere();
  return {
    body,
    seen,
    cloth: new THREE.MeshStandardMaterial({
      name: 'player-cloth',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0,
    }),
  };
}

let building: Generator<void, PlayerKit> | null = null;
/** One piece further; the kit once it is whole. */
export function advancePlayerKit(): PlayerKit | null {
  if (kit) return kit;
  building ??= build();
  const { done, value } = building.next();
  if (done) kit = value;
  return kit;
}
/** Ready now, whatever is left to build. */
export function getPlayerKit(): PlayerKit {
  while (!advancePlayerKit());
  return kit!;
}
