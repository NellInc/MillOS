/**
 * THE CHURCHYARD'S WALL AND GRAVES (finStreets), in the church's own stone.
 *
 * The wall was one long brown box under a flat board, and every grave the same slab on
 * a black foot. Here the wall has courses, a footing and a saddleback coping laid stone
 * by stone; the pub's court and the school have the same wall, lower. The headstones
 * are of many heights and five shapes, each sunk in the turf and leaning its own way,
 * with a few lines cut in the face towards the street.
 *
 * All of it is one mesh with the church's material, in place of the sixty discs and lenses
 * that the left-out lamps no longer draw. Church frame, metres: +z
 * is the west front, +x the street; the village's z is 40 less.
 */
import * as THREE from 'three';
import {
  STREETS_CHURCHYARD,
  VILLAGE_YARD_WALLS,
  type PlanPoint,
} from '../../../constants/villageStreets';
import { PARISH_CHURCH_Z } from '../../../constants/parishChurchLayout';
import { wallFrame, ChurchMasonry, type Frame, type P2, type P3 } from './churchMasonry';

type Tone = readonly [number, number, number];
const tone = (hex: string, by = 1): Tone => {
  const c = new THREE.Color(hex);
  return [c.r * by, c.g * by, c.b * by];
};
const between = (a: Tone, b: Tone, t: number): Tone => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** A stable number from 0 to 1 for a place. */
const chance = (x: number, z: number, n: number) => {
  const value = Math.sin(x * 12.9898 + z * 78.233 + n * 37.719) * 43758.5453;
  return value - Math.floor(value);
};

const WALL = tone('#dcd7c8');
const FOOTING = tone('#b9b6a2');
const COPING = [tone('#e6e2d5'), tone('#bfbda6')] as const;
/** Half the wall's thickness, as it was; the coping stands 6 cm out on both sides. */
const HALF = 0.18;
const COPING_HALF = 0.24;

/** One run of wall between two piers. */
function yardWall(b: ChurchMasonry, a: PlanPoint, c: PlanPoint, height: number) {
  const length = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const [ux, uz] = [(c[0] - a[0]) / length, (c[1] - a[1]) / length];
  const middle: P3 = [(a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2 - PARISH_CHURCH_Z];
  for (const side of [-1, 1]) {
    const f = wallFrame(middle, side * uz, -side * ux);
    const face = (half: number, y0: number, y1: number, out: number, tint: Tone) =>
      b.face(
        f,
        [
          [-half, y0],
          [half, y0],
          [half, y1],
          [-half, y1],
        ],
        out,
        'ashlar',
        tint
      );
    face(length / 2, 0.1, height, HALF, WALL);
    face(length / 2, -0.06, 0.1, HALF + 0.045, FOOTING);
    // The footing's sloped top.
    const at = (s: number, y: number, out: number): P3 => [
      f.o[0] + f.s[0] * s + f.n[0] * out,
      y,
      f.o[2] + f.s[2] * s + f.n[2] * out,
    ];
    b.panel(
      [
        at(-length / 2, 0.1, HALF + 0.045),
        at(length / 2, 0.1, HALF + 0.045),
        at(length / 2, 0.135, HALF),
        at(-length / 2, 0.135, HALF),
      ],
      'dressed',
      FOOTING,
      { out: [f.n[0], 1, f.n[2]] }
    );
  }
  // Coping: stones of 0.8 to 1.2 m, each set by eye.
  const count = Math.max(1, Math.round(length / 1));
  const cuts = Array.from({ length: count + 1 }, (_, i) =>
    i === 0 || i === count
      ? (i / count) * length
      : ((i + (chance(a[0] + i, a[1], 1) - 0.5) * 0.36) / count) * length
  );
  for (let i = 0; i < count; i++) {
    const [from, to] = [cuts[i] + 0.007, cuts[i + 1] - 0.007];
    const [x, z] = [a[0] + ux * from, a[1] + uz * from];
    const n = (k: number) => chance(x, z, k);
    // `s` across the wall, `n` along it.
    const f: Frame = {
      ...wallFrame([x, height + (n(2) - 0.5) * 0.012, z - PARISH_CHURCH_Z], ux, uz),
    };
    const shift = (n(3) - 0.5) * 0.018;
    const ridge = 0.135 + n(4) * 0.02;
    b.prism(
      f,
      [
        [-COPING_HALF + shift, 0],
        [COPING_HALF + shift, 0],
        [COPING_HALF + shift, 0.055],
        [shift + 0.05, ridge],
        [shift - 0.05, ridge],
        [-COPING_HALF + shift, 0.055],
      ],
      0,
      to - from,
      'dressed',
      between(COPING[0], COPING[1], n(5) * n(5)),
      { back: true }
    );
  }
}

/** The square pier at a run's end, with a low pyramid on it. */
function yardPier(b: ChurchMasonry, [x, vz]: PlanPoint, height: number) {
  const z = vz - PARISH_CHURCH_Z;
  const top = height + 0.18;
  b.box([x - 0.25, -0.06, z - 0.25], [x + 0.25, top, z + 0.25], 'ashlar', WALL);
  b.box([x - 0.29, -0.06, z - 0.29], [x + 0.29, 0.13, z + 0.29], 'ashlar', FOOTING);
  b.box([x - 0.31, top, z - 0.31], [x + 0.31, top + 0.075, z + 0.31], 'dressed', COPING[0], {
    under: true,
  });
  const base = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  base.forEach(([sx, sz], i) => {
    const [tx, tz] = base[(i + 1) % 4];
    b.panel(
      [
        [x + sx * 0.28, top + 0.075, z + sz * 0.28],
        [x + tx * 0.28, top + 0.075, z + tz * 0.28],
        [x, top + 0.2, z],
      ],
      'dressed',
      COPING[1],
      { out: [sx + tx, 1, sz + tz] }
    );
  });
}

type Shape = 'round' | 'gothic' | 'shouldered' | 'flat' | 'ogee';
export interface Headstone {
  readonly x: number;
  readonly z: number;
  /** Half the width, and the height at the middle above the grass. */
  readonly half: number;
  readonly height: number;
  readonly shape: Shape;
  /** Degrees it leans back from the street, and to its own left. */
  readonly lean: number;
  readonly roll: number;
  readonly foot?: boolean;
}
const stone = (
  x: number,
  z: number,
  half: number,
  height: number,
  shape: Shape,
  lean: number,
  roll: number,
  foot = false
): Headstone => ({ x, z, half, height, shape, lean, roll, foot });

/** Every headstone, its face to the street. None stands on gravel, in a bed or at a bench. */
export const HEADSTONES: readonly Headstone[] = [
  // Street side of the nave.
  stone(6.55, -6.3, 0.3, 0.74, 'round', 5, -2),
  stone(6.62, -4.45, 0.35, 1.02, 'shouldered', -3, 1.5, true),
  stone(6.5, -2.55, 0.25, 0.55, 'gothic', 7, 3),
  stone(6.66, -0.55, 0.36, 1.08, 'ogee', -2, -1),
  stone(7.95, -3.6, 0.28, 0.68, 'shouldered', 4, -5),
  stone(7.95, -7.5, 0.31, 0.58, 'flat', -6, 2),
  stone(5.35, -5.35, 0.23, 0.45, 'round', 8, -3),
  stone(5.4, -1.5, 0.29, 0.66, 'gothic', -4, 2),
  // Behind the church.
  stone(-8.05, -6.0, 0.32, 0.86, 'round', -5, 2),
  stone(-8.15, -4.3, 0.3, 1.1, 'gothic', 3, -1),
  stone(-7.95, -2.6, 0.36, 0.6, 'shouldered', 6, 4),
  stone(-8.1, -0.75, 0.28, 0.98, 'ogee', -2, -3),
  stone(-6.4, -2.75, 0.25, 0.47, 'flat', 8, -2),
  stone(-6.35, -0.95, 0.33, 0.9, 'round', -3, 1, true),
  stone(-6.3, 0.75, 0.3, 0.7, 'gothic', 4, -4),
  // On the two lawns before the west front.
  stone(-5.6, 3.85, 0.3, 0.8, 'shouldered', -4, -2),
  stone(5.75, 4.95, 0.27, 0.56, 'round', 6, 3),
];
/** A slab on six legs, long way across the church. */
export const TABLE_TOMB = { x: -5.1, z: 5.65, halfX: 0.98, halfZ: 0.47, height: 0.74 } as const;

const STONES = [tone('#d9d5c6'), tone('#b5b19c'), tone('#c0b195'), tone('#a2a59a')] as const;
const CUT = tone('#4a463d');
const SUNK = -0.16;

/** A stone's outline from below the turf to its head, anticlockwise. */
export function headstoneOutline({ half: w, height: h, shape }: Headstone): P2[] {
  const arc = (r: number, from: number, to: number, count: number, y: number): P2[] =>
    Array.from({ length: count + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / count;
      return [Math.cos(a) * r, y + Math.sin(a) * r];
    });
  const foot: P2[] = [
    [-w, SUNK],
    [w, SUNK],
  ];
  if (shape === 'round') return [...foot, ...arc(w, 0, Math.PI, 8, h - w)];
  if (shape === 'gothic') {
    const y = h - w * 1.5;
    return [...foot, [w, y], [w * 0.82, y + w * 0.66], [0, h], [-w * 0.82, y + w * 0.66], [-w, y]];
  }
  if (shape === 'shouldered') {
    const r = w * 0.66;
    return [
      ...foot,
      [w, h - r - 0.05],
      [r, h - r - 0.05],
      ...arc(r, 0, Math.PI, 6, h - r),
      [-r, h - r - 0.05],
      [-w, h - r - 0.05],
    ];
  }
  if (shape === 'ogee') {
    const y = h - w * 0.62;
    return [
      ...foot,
      [w, y],
      [w * 0.62, y + w * 0.12],
      [w * 0.36, y + w * 0.44],
      [0, h],
      [-w * 0.36, y + w * 0.44],
      [-w * 0.62, y + w * 0.12],
      [-w, y],
    ];
  }
  return [...foot, [w, h - 0.03], [w - 0.04, h], [-w + 0.04, h], [-w, h - 0.03]];
}

/** An upright frame facing +x at (x, z), leaning back by `lean` and to its left by `roll`. */
function leaningFrame(x: number, z: number, lean: number, roll: number): Frame {
  const m = new THREE.Matrix4()
    .makeRotationY(Math.PI / 2)
    .multiply(new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(roll)))
    .multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(-lean)));
  const axis = (i: number): P3 => {
    const v = new THREE.Vector3().setFromMatrixColumn(m, i);
    return [v.x, v.y, v.z];
  };
  return { o: [x, 0, z], s: axis(0), t: axis(1), n: axis(2) };
}

function headstone(b: ChurchMasonry, grave: Headstone) {
  const { x, z, half, height, shape, lean, roll, foot } = grave;
  const n = (k: number) => chance(x, z, k);
  const f = leaningFrame(x, z, lean, roll);
  const thick = 0.045 + 0.03 * n(1);
  const tint = between(STONES[Math.floor(n(2) * STONES.length)], STONES[1], n(3) * 0.4);
  const outline = headstoneOutline(grave);
  // Damp and moss rise from the turf: the lowest hand's width is a greener stone.
  b.prism(f, outline, -thick, thick, 'dressed', tint, {
    back: true,
    concave: shape === 'shouldered' || shape === 'ogee',
    skip: (edge) => edge === 0,
  });
  const moss = between(tint, tone('#6f7a4e'), 0.6);
  for (const back of [false, true])
    b.face(
      f,
      [
        [-half, SUNK],
        [half, SUNK],
        [half, 0.05 + 0.05 * n(4)],
        [half * 0.2, 0.03 + 0.04 * n(5)],
        [-half * 0.5, 0.07 + 0.05 * n(6)],
        [-half, 0.04],
      ],
      back ? -thick - 0.003 : thick + 0.003,
      'plain',
      moss,
      { back, concave: true }
    );
  // A small cross, then four or five lines of letters, two or three words to a line. The
  // cut is the stone's own colour in shade, not ink.
  const cut = between(tint, CUT, 0.72);
  const stroke = (x0: number, x1: number, y0: number, y1: number) =>
    b.face(
      f,
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      thick + 0.004,
      'plain',
      cut
    );
  const top = height - half * (shape === 'flat' ? 0.45 : 0.95);
  const pitch = Math.min(0.095, (top - 0.12) / 5);
  const reach = half * 0.74;
  const crowned = shape !== 'flat' && height > 0.6;
  if (crowned) {
    stroke(-0.006, 0.006, top - 0.02, top + 0.055);
    stroke(-0.024, -0.006, top + 0.021, top + 0.032);
    stroke(0.006, 0.024, top + 0.021, top + 0.032);
  }
  for (let line = crowned ? 1 : 0; line < 5; line++) {
    const y = top - line * pitch;
    // The name stands in larger letters than the rest.
    const tall = pitch * (line === 1 ? 0.42 : 0.27);
    const letter = Math.max(0.021, tall * 0.82);
    const thin = letter * 0.19;
    const wide = reach * (0.62 + 0.38 * n(10 + line));
    const words = 2 + Math.floor(n(20 + line) * 2);
    for (let word = 0; word < words; word++) {
      const from = -wide + (2 * wide * word) / words + (word ? 0.012 : 0);
      const to = -wide + (2 * wide * (word + 1)) / words - 0.012;
      const count = Math.max(2, Math.floor((to - from) / letter));
      for (let k = 0; k < count; k++) {
        const at = from + ((to - from) * k) / count;
        const kind = Math.floor(n(40 + line * 31 + word * 11 + k) * 5);
        const end = at + letter * 0.62;
        stroke(at, at + thin, y - tall, y); // every letter has its stem
        if (kind === 0) stroke(at + thin, end, y - tall, y - tall + thin); // L
        if (kind === 1) stroke(at + thin, end, y - thin, y); // F, T
        if (kind === 2) stroke(end - thin, end, y - tall, y); // H, N, U
        if (kind === 3) stroke(at + thin, end, y - tall * 0.56, y - tall * 0.56 + thin); // E
      }
    }
  }
  if (!foot) return;
  const small: Headstone = { ...grave, half: 0.15, height: 0.3, shape: 'round' };
  b.prism(
    leaningFrame(x + 1.55, z, -lean, roll),
    headstoneOutline(small),
    -0.04,
    0.04,
    'dressed',
    tint,
    { back: true, skip: (edge) => edge === 0 }
  );
}

function tableTomb(b: ChurchMasonry) {
  const { x, z, halfX, halfZ, height } = TABLE_TOMB;
  b.box([x - halfX, -0.05, z - halfZ], [x + halfX, 0.07, z + halfZ], 'dressed', STONES[1]);
  for (const sx of [-1, 0, 1])
    for (const sz of [-1, 1]) {
      const [lx, lz] = [x + sx * (halfX - 0.14), z + sz * (halfZ - 0.12)];
      b.box(
        [lx - 0.075, 0.07, lz - 0.075],
        [lx + 0.075, height - 0.1, lz + 0.075],
        'dressed',
        STONES[0]
      );
    }
  b.box(
    [x - halfX - 0.05, height - 0.1, z - halfZ - 0.05],
    [x + halfX + 0.05, height, z + halfZ + 0.05],
    'dressed',
    STONES[0],
    { under: true }
  );
}

let built: THREE.BufferGeometry | null = null;
/** Every wall, pier and grave. Off, nothing is built. */
export function yardStonesGeometry(): THREE.BufferGeometry | null {
  if (built || !STREETS_CHURCHYARD) return built;
  const b = new ChurchMasonry();
  const piers = new Map<string, readonly [PlanPoint, number]>();
  for (const [a, c, height] of VILLAGE_YARD_WALLS) {
    yardWall(b, a, c, height);
    for (const end of [a, c]) piers.set(`${end[0]}:${end[1]}`, [end, height]);
  }
  for (const [end, height] of piers.values()) yardPier(b, end, height);
  for (const grave of HEADSTONES) headstone(b, grave);
  tableTomb(b);
  built = b.finish('village-yard-stones');
  return built;
}
