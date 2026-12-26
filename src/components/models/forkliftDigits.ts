import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ForkliftCabTier } from '../../constants/forkliftCab';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { wheatBadge } from '../truckbay/millSigns';

/**
 * The fleet number painted on a forklift (art entry B8): two brushed digits on
 * each flank and one pair on the tail, flat shapes a few millimetres off the
 * body. Vehicle metres, forks toward +z.
 */
type Point = readonly [number, number];

/** A stroke of paint `width` wide along `points`, square at its ends, mitred at its corners. */
function stroke(points: readonly Point[], width: number, closed = false): THREE.BufferGeometry {
  const n = points.length;
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const before = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
    const here = points[i];
    const after = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const a = new THREE.Vector2(here[0] - before[0], here[1] - before[1]);
    const b = new THREE.Vector2(after[0] - here[0], after[1] - here[1]);
    if (a.lengthSq() === 0) a.copy(b);
    if (b.lengthSq() === 0) b.copy(a);
    a.normalize();
    b.normalize();
    const across = new THREE.Vector2(-a.y - b.y, a.x + b.x).normalize();
    const half = Math.min(width, width / 2 / Math.max(0.35, across.x * -a.y + across.y * a.x));
    positions.push(here[0] + across.x * half, here[1] + across.y * half, 0);
    positions.push(here[0] - across.x * half, here[1] - across.y * half, 0);
  }
  for (let i = 0; i < (closed ? n : n - 1); i += 1) {
    const [p, q] = [i * 2, ((i + 1) % n) * 2];
    index.push(p, p + 1, q, p + 1, q + 1, q);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

const arc = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  steps: number
) =>
  Array.from({ length: steps + 1 }, (_, i): Point => {
    const a = from + ((to - from) * i) / steps;
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
  });

/** Digits one unit tall about their middle, drawn in strokes this wide. */
const WEIGHT = 0.16;
const HALF = (1 - WEIGHT) / 2;
const WIDE = 0.24;
const DIGITS: Readonly<Record<string, () => THREE.BufferGeometry[]>> = {
  '0': () => {
    const bend = HALF - WIDE;
    return [
      stroke(
        [
          ...arc(0, bend, WIDE, WIDE, 0, Math.PI, 10),
          ...arc(0, -bend, WIDE, WIDE, Math.PI, Math.PI * 2, 10),
        ],
        WEIGHT,
        true
      ),
    ];
  },
  '1': () => [
    stroke(
      [
        [-0.17, 0.25],
        [0.04, HALF - 0.02],
        [0.04, -0.5],
      ],
      WEIGHT
    ),
  ],
  '2': () => [
    stroke(
      [
        ...arc(0, HALF - WIDE, WIDE, WIDE, Math.PI * 0.94, -Math.PI * 0.18, 12),
        [-WIDE + 0.03, -HALF],
        [WIDE + 0.08, -HALF],
      ],
      WEIGHT
    ),
  ],
};
const SPACING = 0.72;

/** `text` in digits, `height` metres tall, about the origin and facing +z. */
export function paintedDigits(text: string, height: number): THREE.BufferGeometry {
  const parts = [...text].flatMap((digit, i) =>
    (DIGITS[digit]?.() ?? []).map((part) =>
      part.translate((i - (text.length - 1) / 2) * SPACING, 0, 0)
    )
  );
  const joined = parts.length ? mergeGeometries(parts, false) : null;
  parts.forEach((part) => part.dispose());
  if (!joined) throw new Error(`No digits to paint for ${text}`);
  const normals = new Float32Array(joined.getAttribute('position').count * 3);
  for (let i = 2; i < normals.length; i += 3) normals[i] = 1;
  joined.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return joined.scale(height, height, height);
}

interface NumberPlaces {
  /** Half the body's width where the panel is flat, then the middle of the flank's number. */
  flank: { x: number; y: number; z: number; height: number };
  /** On the tail, beside the tow pin: its face, and how far that leans in toward its top. */
  tail: { x: number; y: number; z: number; height: number; lean: number };
}
/** Measured on the drawn body: the authored shell, and the low tier's boxes. */
export const FORKLIFT_NUMBER_PLACES: Readonly<Record<ForkliftCabTier, NumberPlaces>> = {
  authored: {
    flank: { x: 0.4125, y: 0.42, z: -0.44, height: 0.2 },
    tail: { x: 0.17, y: 0.525, z: -1.2055, height: 0.085, lean: Math.atan(0.227) },
  },
  compact: {
    flank: { x: 0.7275, y: 0.8, z: -0.45, height: 0.3 },
    tail: { x: 0, y: 0.42, z: -1.4075, height: 0.15, lean: 0 },
  },
};

/** One colour over a whole part, and a place for the maps it has not got. */
function inked(part: THREE.BufferGeometry, colour: string): THREE.BufferGeometry {
  const { count } = part.getAttribute('position');
  const c = new THREE.Color(colour);
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) c.toArray(colours, i * 3);
  part.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return part;
}

export const FORKLIFT_NUMBER_INK = '#1c2023';
/** Where the mill's badge goes on each flank (D14), ahead of the number. */
export const FORKLIFT_BADGE_PLACES: Readonly<
  Record<ForkliftCabTier, { x: number; y: number; z: number; radius: number }>
> = {
  authored: { x: 0.4125, y: 0.46, z: 0.02, radius: 0.085 },
  compact: { x: 0.7275, y: 0.8, z: 0.05, radius: 0.15 },
};

/** Both flanks and the tail, in one piece; with `badge`, the mill's mark on each flank as well. */
export function forkliftNumberGeometry(
  text: string,
  tier: ForkliftCabTier,
  badge = false
): THREE.BufferGeometry {
  const { flank, tail } = FORKLIFT_NUMBER_PLACES[tier];
  const parts = [
    ...[1, -1].map((side) =>
      paintedDigits(text, flank.height)
        .rotateY((side * Math.PI) / 2)
        .translate(side * flank.x, flank.y, flank.z)
    ),
    paintedDigits(text, tail.height)
      .rotateX(-tail.lean)
      .rotateY(Math.PI)
      .translate(tail.x, tail.y, tail.z),
  ];
  if (badge) {
    parts.forEach((part) => inked(part, FORKLIFT_NUMBER_INK));
    const { x, y, z, radius } = FORKLIFT_BADGE_PLACES[tier];
    const mark = new PlotGeometry();
    for (const side of [1, -1])
      wheatBadge(
        mark,
        radius,
        new THREE.Matrix4()
          .makeTranslation(side * (x + 0.002), y, z)
          .multiply(new THREE.Matrix4().makeRotationY((side * Math.PI) / 2))
      );
    parts.push(mark.finish({ keepIndices: true }));
  }
  const joined = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!joined) throw new Error('Could not paint the forklift');
  joined.name = `forklift-number-${text}`;
  joined.computeBoundingSphere();
  return joined;
}
