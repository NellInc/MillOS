/**
 * endHills: what stands on the near hills beside leaf, in the hill town's one mesh: the
 * boles of its trees, and sheep and cattle in the pastures over the village.
 *
 * Each part is handed on as flat faces; `hillTown.ts` gives them their paint. Seen from
 * 50 to 300 m, so an animal is a barrel, a neck, a head and four legs, and no more.
 */
import { hash, hasRows, holdingAt, holdingUse, noise } from './hillMaps';
import { groveBole, type GroveTree } from './hillGrove';

type V3 = [number, number, number];
export type StockFace = (points: V3[], tint: string) => void;
type GroundAt = (x: number, z: number) => number;

/** Old bark in daylight: grey over brown. The game before had near black. */
const BARK = ['#5d5246', '#665b4d', '#544a40', '#6d6354'] as const;

/** Rings of points joined by quads, wound to face outwards; the last one closed if asked. */
function skin(face: StockFace, rings: V3[][], tint: string, close = false) {
  for (let r = 1; r < rings.length; r++) {
    const low = rings[r - 1],
      high = rings[r];
    low.forEach((_, i) => {
      const j = (i + 1) % low.length;
      face([low[i], low[j], high[j], high[i]], tint);
    });
  }
  if (!close) return;
  const top = rings[rings.length - 1];
  for (let i = 1; i + 1 < top.length; i++) face([top[0], top[i], top[i + 1]], tint);
}

/** A bole that spreads at the root, tapers and leans a little, up into the lowest leaf. */
export function growBole(face: StockFace, tree: GroveTree) {
  if (!tree.form || tree.form === 'bush') return;
  const s = tree.scale;
  const seed = Math.round(tree.x * 9) * 5 + Math.round(tree.z * 9);
  const thick = (tree.form === 'oak' ? 0.21 : tree.form === 'thorn' ? 0.12 : 0.155) * s;
  const top = (groveBole(tree.form) + 0.5) * s;
  const reach = Math.hypot(tree.x, tree.z);
  const near = reach < 322;
  const sides = near ? 5 : reach < 380 ? 4 : 3;
  const lean = (hash(seed, 1, 85) - 0.5) * 0.24 * top,
    away = (hash(seed, 2, 85) - 0.5) * 0.24 * top,
    turn = hash(seed, 3, 85) * 3;
  const ring = (y: number, radius: number, t: number): V3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = turn - (i / sides) * Math.PI * 2;
      const r = radius * (1 + (i % 2 ? 0.14 : 0) * (1 - t));
      return [tree.x + lean * t + Math.cos(a) * r, tree.y + y, tree.z + away * t + Math.sin(a) * r];
    });
  const tint = BARK[Math.floor(hash(seed, 4, 85) * BARK.length)];
  skin(
    face,
    near
      ? [
          ring(-0.6, thick * 2, 0),
          ring(0.16 * s, thick * 1.22, 0.1),
          ring(top * 0.6, thick * 0.86, 0.6),
          ring(top, thick * 0.7, 1),
        ]
      : [ring(-0.6, thick * 1.5, 0), ring(top, thick * 0.8, 1)],
    tint
  );
}

interface Beast {
  readonly length: number;
  readonly girth: number;
  readonly leg: number;
  readonly coat: readonly string[];
  readonly face: readonly string[];
}
const BEASTS: Record<'sheep' | 'cattle', Beast> = {
  sheep: { length: 1.15, girth: 0.36, leg: 0.4, coat: ['#cfc7b4', '#c4bba6', '#d6cfbf'], face: ['#2c2824', '#cfc7b4'] }, // prettier-ignore
  cattle: { length: 1.9, girth: 0.42, leg: 0.72, coat: ['#5b3222', '#6b3d28', '#2d2622'], face: ['#4a291d', '#d8d0c0'] }, // prettier-ignore
};

function layBeast(
  face: StockFace,
  kind: keyof typeof BEASTS,
  x: number,
  z: number,
  yaw: number,
  y: number,
  seed: number
) {
  // prettier-ignore
  const b = BEASTS[kind];
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const at = (along: number, up: number, across: number): V3 => [
    x + cos * along - sin * across,
    y + up,
    z + sin * along + cos * across,
  ];
  const coat = b.coat[Math.floor(hash(seed, 1, 86) * b.coat.length)],
    head = b.face[hash(seed, 2, 86) < 0.6 ? 0 : 1];
  const grazes = hash(seed, 3, 86) < 0.72;
  const back = b.leg + b.girth;
  // The barrel: six sides, five stations, drawn from the tail to the neck.
  const loop = (along: number, up: number, r: number): V3[] =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      return at(along, up + Math.sin(a) * r, Math.cos(a) * r * 0.86);
    });
  const L = b.length / 2;
  skin(
    face,
    [
      loop(-L, back + 0.02, b.girth * 0.35),
      loop(-L * 0.82, back, b.girth * 0.92),
      loop(0, back - 0.03, b.girth),
      loop(L * 0.72, back + 0.02, b.girth * 0.88),
      loop(L, back + 0.1, b.girth * 0.42),
    ],
    coat,
    true
  );
  // Neck and head, down in the grass or up.
  const reach = b.length * 0.34;
  const nose = grazes ? 0.1 : back + b.girth * 1.15;
  skin(
    face,
    [
      loop(L * 0.86, back + 0.08, b.girth * 0.46),
      loop(L + reach * 0.5, (back + nose) / 2 + 0.08, b.girth * 0.36),
      loop(L + reach * (grazes ? 0.8 : 1.35), nose, b.girth * 0.2),
    ],
    head,
    true
  );
  const t = b.girth * 0.17;
  for (const [i, along] of [-L * 0.68, L * 0.62].entries())
    for (const side of [-1, 1]) {
      const step = (hash(seed, 4 + i * 2 + side, 86) - 0.5) * 0.22;
      const foot = (o: number, up: number): V3[] =>
        [
          [-t, -t],
          [-t, t],
          [t, t],
          [t, -t],
        ].map(([a, c]) => at(along + o + a, up, side * b.girth * 0.48 + c));
      skin(face, [foot(step, -0.12), foot(0, b.leg + 0.06)], kind === 'sheep' ? '#2f2a26' : coat);
    }
}

/** Flocks and a small herd: angle, radius, spread (m), how many. All in fields seen from the village. */
export const HILL_STOCK = [
  ['sheep', -3.08, 308, 15, 11],
  ['sheep', 2.96, 304, 13, 9],
  ['cattle', -2.86, 306, 13, 6],
  ['sheep', -2.62, 312, 12, 8],
  ['cattle', 2.7, 308, 12, 6],
  ['sheep', -1.9, 344, 14, 9],
] as const;

/** Every beast that stands on grass and clear of its hedge. */
export function putStock(
  face: StockFace,
  groundAt: GroundAt,
  barred: (x: number, z: number) => boolean
) {
  // prettier-ignore
  let stood = 0;
  HILL_STOCK.forEach(([kind, angle, radius, spread, count], h) => {
    const cx = Math.cos(angle) * radius,
      cz = Math.sin(angle) * radius;
    const taken: Array<[number, number]> = [];
    for (let n = 0; n < count * 6 && taken.length < count; n++) {
      const key = h * 811 + n;
      const a = hash(key, 1, 87) * Math.PI * 2,
        d = Math.sqrt(hash(key, 2, 87)) * spread;
      const x = cx + Math.cos(a) * d * 1.4,
        z = cz + Math.sin(a) * d;
      const { id, edge } = holdingAt(x, z);
      const { crop, turned } = holdingUse(id, Math.hypot(x, z));
      if (edge < 3 || hasRows(crop) || turned || barred(x, z)) continue;
      if (taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2.6)) continue;
      taken.push([x, z]);
      // They graze much the same way, as a flock does.
      const yaw = noise(cx + n * 0.2, cz, 88) * 6 + (hash(key, 3, 87) - 0.5) * 2.4;
      layBeast(face, kind, x, z, yaw, groundAt(x, z), key);
      stood++;
    }
  });
  return stood;
}
