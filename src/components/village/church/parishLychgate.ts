/**
 * The lychgate in the churchyard's street wall (ART F4), and the porch it leads
 * to. They are one mesh, apart from the church, which fills its own.
 *
 * Two low stone walls carry an oak frame: posts, wall plates, a truss at each
 * end with arched braces under it, and a steep slate roof whose gables face the
 * street and the porch. An iron lantern hangs from the middle collar round the
 * lens that `churchyardMoves.ts` carries here.
 */
import * as THREE from 'three';
import { CHURCHYARD_WALL, PARISH_CHURCH } from '../../../constants/parishChurchLayout';
import {
  ChurchMasonry,
  offsetLine,
  onFrame,
  wallFrame,
  type Frame,
  type P2,
  type P3,
} from './churchMasonry';
import { buildPorch, slateRoof, TONE } from './parishChurchGeometry';

const { side, wallHalf, wallReach } = PARISH_CHURCH.lychgate;
/** The slate's line: over the posts, and at the ridge. */
const ROOF = { half: side, eaves: 2.42, ridge: 4.36 } as const;
const PITCH = (ROOF.ridge - ROOF.eaves) / ROOF.half;
const OVER = 0.42;
/** Half the roof's length, and where the two outer trusses stand. */
const REACH = 1.36;
const TRUSS = 0.98;
const SEAT = 0.74;
const roofAt = (s: number) => ROOF.ridge - PITCH * Math.abs(s);

export function buildLychgate(b: ChurchMasonry) {
  // s runs along the street, d towards it.
  const f = wallFrame([CHURCHYARD_WALL.x, 0, PARISH_CHURCH.lychgateZ], 1, 0);
  const upright: P3 = [0, 1, 0];
  /** Down one slope of the roof. */
  const slope = (hand: number): P3 => [f.s[0] * hand, -PITCH, f.s[2] * hand];
  const block = (
    s0: number,
    s1: number,
    y0: number,
    y1: number,
    d0: number,
    d1: number,
    band: 'oak' | 'ashlar' | 'dressed' | 'plain',
    tone: readonly [number, number, number],
    grain?: P3
  ) =>
    b.prism(
      f,
      [
        [s0, y0],
        [s1, y0],
        [s1, y1],
        [s0, y1],
      ],
      d0,
      d1,
      band,
      tone,
      { back: true, grain }
    );

  for (const hand of [-1, 1] as const) {
    const s = hand * side;
    block(s - wallHalf, s + wallHalf, -0.1, SEAT, -wallReach, wallReach, 'ashlar', TONE.wallShade);
    block(
      s - wallHalf - 0.07,
      s + wallHalf + 0.07,
      -0.1,
      0.2,
      -wallReach - 0.07,
      wallReach + 0.07,
      'dressed',
      TONE.worn
    );
    const cap = wallHalf + 0.05;
    block(
      s - cap,
      s + cap,
      SEAT,
      SEAT + 0.09,
      -wallReach - 0.05,
      wallReach + 0.05,
      'dressed',
      TONE.weathered
    );
    // The oak seat between the posts, where bearers and walkers have always waited.
    block(s - 0.19, s + 0.19, SEAT + 0.09, SEAT + 0.135, -0.86, 0.86, 'oak', TONE.oldOak, f.n);
    for (const end of [-1, 1] as const) {
      const d = end * TRUSS;
      block(
        s - 0.085,
        s + 0.085,
        SEAT + 0.09,
        2.12,
        d - 0.085,
        d + 0.085,
        'oak',
        TONE.oldOak,
        upright
      );
      // A chamfered foot, so the post does not grow out of the stone.
      block(
        s - 0.115,
        s + 0.115,
        SEAT + 0.09,
        SEAT + 0.2,
        d - 0.115,
        d + 0.115,
        'oak',
        TONE.oldOakShade,
        f.s
      );
      // Braces along the wall plate, one from each post.
      const along = wallFrame(onFrame(f, s, 0), 0, 1);
      const line = [0, 0.33, 0.67, 1].map((t): P2 => {
        const a = (t * Math.PI) / 2;
        return [end * (TRUSS - 0.05 - 0.6 * (1 - Math.cos(a))), 1.5 + 0.63 * Math.sin(a)];
      });
      curved(b, along, line, 0.1, -0.04, 0.04);
    }
    block(s - 0.085, s + 0.085, 2.12, 2.3, -REACH + 0.05, REACH - 0.05, 'oak', TONE.oldOak, f.n);
  }

  // A truss over each pair of posts, seen from both sides.
  for (const end of [-1, 1] as const) {
    const d = end * TRUSS;
    const timber = (points: readonly P2[], thick: number, grain: P3) =>
      b.prism(f, points, d - thick, d + thick, 'oak', TONE.oldOak, {
        back: true,
        concave: true,
        grain,
      });
    const inner = side - 0.085;
    // The tie, cambered: straight below at the posts, a little higher in the middle.
    timber(
      [
        [-inner, 2.1],
        [-0.8, 2.15],
        [0, 2.19],
        [0.8, 2.15],
        [inner, 2.1],
        [inner, 2.32],
        [0, 2.41],
        [-inner, 2.32],
      ],
      0.075,
      f.s
    );
    timber(
      [
        [-0.075, 2.4],
        [0.075, 2.4],
        [0.075, 4.1],
        [-0.075, 4.1],
      ],
      0.06,
      upright
    );
    for (const hand of [-1, 1] as const) {
      const low = roofAt(1.5) - 0.02;
      const high = roofAt(0.06) - 0.02;
      timber(
        [
          [hand * 1.5, low - 0.19],
          [hand * 1.5, low],
          [hand * 0.06, high],
          [hand * 0.06, high - 0.19],
        ],
        0.07,
        slope(hand)
      );
      // Struts from the king post's foot, and arched braces under the tie.
      const curve = (from: P2, to: P2, sag: number): P2[] =>
        [0, 0.25, 0.5, 0.75, 1].map((t) => {
          const lift = 4 * sag * t * (1 - t);
          return [
            hand * (from[0] + (to[0] - from[0]) * t + lift),
            from[1] + (to[1] - from[1]) * t + lift,
          ];
        });
      for (const [line, width, thick] of [
        [curve([0.05, 2.55], [0.74, 3.32], -0.05), 0.1, 0.045],
        [curve([1.53, 1.28], [0.62, 2.18], 0.12), 0.13, 0.05],
      ] as const)
        curved(b, f, line, width, d - thick, d + thick);
    }
  }
  // The middle collar, and the lantern on its rod.
  const level = 3.24;
  const across = (ROOF.ridge - level) / PITCH - 0.03;
  block(-across, across, level - 0.14, level, -0.06, 0.06, 'oak', TONE.oldOak, f.s);
  block(-0.012, 0.012, 2.4, level - 0.14, -0.012, 0.012, 'plain', TONE.iron);
  block(-0.06, 0.06, 2.31, 2.41, -0.06, 0.06, 'plain', TONE.iron);
  block(-0.13, 0.13, 2.225, 2.31, -0.13, 0.13, 'plain', TONE.iron);
  block(-0.165, 0.165, 2.205, 2.232, -0.165, 0.165, 'plain', TONE.iron);
  // Glazing bars: a cross on each face, so the glass reads as a lantern and not a block.
  for (const y of [2.07, 2.15])
    for (const hand of [-1, 1]) {
      block(
        -0.1,
        0.1,
        y,
        y + 0.012,
        hand * 0.092 - 0.008,
        hand * 0.092 + 0.008,
        'plain',
        TONE.iron
      );
      block(
        hand * 0.092 - 0.008,
        hand * 0.092 + 0.008,
        y,
        y + 0.012,
        -0.1,
        0.1,
        'plain',
        TONE.iron
      );
    }
  for (const hand of [-1, 1]) {
    block(
      -0.006,
      0.006,
      1.99,
      2.23,
      hand * 0.092 - 0.008,
      hand * 0.092 + 0.008,
      'plain',
      TONE.iron
    );
    block(
      hand * 0.092 - 0.008,
      hand * 0.092 + 0.008,
      1.99,
      2.23,
      -0.006,
      0.006,
      'plain',
      TONE.iron
    );
  }
  block(-0.1, 0.1, 1.965, 1.995, -0.1, 0.1, 'plain', TONE.iron);
  for (const [s, d] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ])
    block(
      s * 0.085 - 0.01,
      s * 0.085 + 0.01,
      1.99,
      2.23,
      d * 0.085 - 0.01,
      d * 0.085 + 0.01,
      'plain',
      TONE.iron
    );

  slateRoof(b, f, ROOF, -REACH, REACH, OVER, false);
  for (const hand of [-1, 1] as const) {
    const edge = side + OVER;
    // Boards under the slates, and the common rafters that carry them.
    b.panel(
      [
        onFrame(f, hand * edge, roofAt(edge) - 0.02, -REACH),
        onFrame(f, hand * edge, roofAt(edge) - 0.02, REACH),
        onFrame(f, 0, roofAt(0) - 0.02, REACH),
        onFrame(f, 0, roofAt(0) - 0.02, -REACH),
      ],
      'oak',
      TONE.oldOakShade,
      { out: [0, -1, 0] }
    );
    for (const d of [-0.65, -0.33, 0, 0.33, 0.65])
      b.prism(
        f,
        [
          [hand * (edge - 0.04), roofAt(edge - 0.04) - 0.02],
          [0, roofAt(0) - 0.02],
          [0, roofAt(0) - 0.13],
          [hand * (edge - 0.04), roofAt(edge - 0.04) - 0.13],
        ],
        d - 0.035,
        d + 0.035,
        'oak',
        TONE.oldOak,
        { back: true, grain: slope(hand), skip: (i) => i === 1 || i === (hand > 0 ? 0 : 2) }
      );
    // Cusped bargeboards on both gables.
    for (const end of [-1, 1] as const) {
      const cusps = 5;
      const top = 0.1;
      const lower: P2[] = [];
      for (let i = 0; i < cusps; i++)
        for (const k of [0, 0.25, 0.5, 0.75]) {
          const s = edge + 0.03 - ((i + k) / cusps) * (edge + 0.03);
          lower.push([hand * s, roofAt(s) - 0.24 + Math.sin(k * Math.PI) * 0.1]);
        }
      lower.push([0, roofAt(0) - 0.24]);
      const outer = end * (REACH + 0.045);
      const inside = end * (REACH - 0.005);
      b.prism(
        f,
        [[0, roofAt(0) + top], [hand * (edge + 0.03), roofAt(edge + 0.03) + top], ...lower],
        Math.min(outer, inside),
        Math.max(outer, inside),
        'oak',
        TONE.oldOak,
        { back: true, concave: true, grain: slope(hand) }
      );
    }
  }
  // A turned drop where the boards meet, and a small oak cross over the street.
  for (const end of [-1, 1] as const) {
    const [x, , z] = onFrame(f, 0, 0, end * (REACH + 0.02));
    b.post(x, z, 3.82, 4.5, 0.05, 0.05, 6, 'oak', TONE.oldOak);
    b.post(x, z, 3.72, 3.82, 0.015, 0.05, 6, 'oak', TONE.oldOak);
    if (end < 0) b.post(x, z, 4.5, 4.62, 0.06, 0.01, 6, 'oak', TONE.oldOak);
  }
  const d = REACH + 0.02;
  block(-0.035, 0.035, 4.46, 5.02, d - 0.03, d + 0.03, 'oak', TONE.oldOak, upright);
  block(-0.17, 0.17, 4.76, 4.83, d - 0.03, d + 0.03, 'oak', TONE.oldOak, f.s);
}

/** A curved brace, seen from both sides. */
function curved(
  b: ChurchMasonry,
  f: Frame,
  line: readonly P2[],
  width: number,
  d0: number,
  d1: number
) {
  const from = onFrame(f, ...line[0]);
  const to = onFrame(f, ...line[line.length - 1]);
  const grain: P3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  b.bar(f, line, width, d0, d1, 'oak', TONE.oldOak, false, false, grain);
  const back = [...offsetLine(line, width / 2), ...offsetLine(line, -width / 2).reverse()];
  b.face(f, back, d0, 'oak', TONE.oldOak, { concave: true, back: true, grain });
}

let built: THREE.BufferGeometry | null = null;
/** The porch and the lychgate: what stands between the street and the south door. */
export function parishPorchGeometry(): THREE.BufferGeometry {
  if (built) return built;
  const b = new ChurchMasonry();
  buildPorch(b);
  buildLychgate(b);
  built = b.finish('parish-church-porch');
  return built;
}
