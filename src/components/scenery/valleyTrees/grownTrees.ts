/**
 * Two kinds no baked model covers, grown from a few rules: the canal's common
 * limes, and pollard willows, cut back to a head at two metres so that a crop
 * of poles stands up from it.
 */

import { stream } from './sprayPixels';
import { measureTree, type Limb, type TreeShape } from './treeShape';

type Point = readonly [number, number, number];

/** A limb through its points, thinning from `r0` to `r1`. */
function limb(points: readonly Point[], radii: readonly number[]): Limb {
  const rings = new Float32Array(points.length * 4);
  let area = 0;
  points.forEach((point, i) => {
    rings.set([...point, radii[i]], i * 4);
    if (i > 0)
      area +=
        Math.hypot(
          point[0] - points[i - 1][0],
          point[1] - points[i - 1][1],
          point[2] - points[i - 1][2]
        ) *
        Math.PI *
        (radii[i] + radii[i - 1]);
  });
  return { rings, area };
}

const at = (points: readonly Point[], t: number): Point => {
  const f = Math.min(points.length - 1.0001, Math.max(0, t * (points.length - 1)));
  const i = Math.floor(f),
    k = f - i;
  return [0, 1, 2].map(
    (a) => points[i][a] + (points[i + 1][a] - points[i][a]) * k
  ) as unknown as Point;
};

/** A common lime of thirty years: a clean bole, a full egg of a crown, low limbs that sweep down. */
export function growLime(): TreeShape {
  const rand = stream(7.31);
  const height = 9.2,
    fork = 2.15,
    reach = 2.9;
  const bole: Point[] = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return [Math.sin(t * 4.1) * 0.1 * t, 0.05 + t * 8.5, Math.cos(t * 3.3) * 0.09 * t - 0.09 * t];
  });
  const limbs: Limb[] = [
    limb(
      bole,
      bole.map((_, i) => (i === 0 ? 0.34 : 0.235 * Math.pow(1 - i / 8.4, 0.75) + 0.012))
    ),
  ];
  const leaves: number[] = [];
  const spread = (point: Point, wide: number, count: number) => {
    for (let n = 0; n < count; n++) {
      const a = rand() * Math.PI * 2,
        r = wide * Math.sqrt(rand());
      leaves.push(
        point[0] + Math.cos(a) * r,
        point[1] + (rand() - 0.55) * wide * 1.5,
        point[2] + Math.sin(a) * r,
        0.075
      );
    }
  };
  const count = 42;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = fork + (height - fork - 1.35) * Math.pow(t, 0.92);
    // An egg: widest a third of the way up, closing to a round top.
    const wide =
      reach * Math.sin(Math.PI * Math.pow(0.15 + 0.79 * t, 0.66)) * (0.88 + rand() * 0.18);
    const angle = i * 2.39996 + rand() * 0.5;
    const start = at(bole, (y - 0.05) / 8.5);
    // Low limbs arch over and droop at the tip; high ones climb.
    const climb = -0.35 + 1.5 * t + rand() * 0.2;
    const arc = 0.75 * (1 - t);
    const points: Point[] = Array.from({ length: 6 }, (_, k) => {
      const s = k / 5;
      const out = wide * s;
      const bend = angle + 0.28 * Math.sin(s * 3 + i);
      return [
        start[0] + Math.cos(bend) * out,
        start[1] + climb * s * wide * 0.5 + arc * Math.sin(Math.PI * Math.min(1, s * 0.9)) * 0.9,
        start[2] + Math.sin(bend) * out,
      ];
    });
    const girth = 0.075 * (1 - 0.55 * t);
    limbs.push(
      limb(
        points,
        points.map((_, k) => girth * (1 - k / 5.6) + 0.006)
      )
    );
    for (let k = 0; k < 5; k++) {
      const from = at(points, 0.34 + k * 0.15);
      const side = (k % 2 === 0 ? 1 : -1) * (0.7 + rand() * 0.4);
      const long = wide * (0.34 - 0.035 * k) * (0.8 + rand() * 0.4);
      const heading = angle + side;
      const twig: Point[] = Array.from({ length: 4 }, (_, q) => {
        const s = q / 3;
        return [
          from[0] + Math.cos(heading) * long * s,
          from[1] + long * s * (0.42 * t + 0.12 - 0.4 * s * (1 - t)),
          from[2] + Math.sin(heading) * long * s,
        ];
      });
      limbs.push(limb(twig, [girth * 0.45, girth * 0.34, girth * 0.22, 0.005]));
      for (const s of [0.4, 0.75, 1]) spread(at(twig, s), 0.5, 11);
    }
    for (const s of [0.55, 0.75, 0.95]) spread(at(points, s), 0.52, 11);
  }
  spread([bole[8][0], height - 0.45, bole[8][2]], 0.55, 90);
  return measureTree(limbs, Float32Array.from(leaves));
}

/** A willow pollard five or six years from its last cut. */
export function growPollard(): TreeShape {
  const rand = stream(3.77);
  const head = 2.05;
  // The bole leans a touch, swells at the foot, and closes in a round, knuckled head.
  const bole: Point[] = [
    [0, 0.04, 0],
    [0.02, 0.4, 0],
    [0.06, 1.15, 0.02],
    [0.1, 1.7, 0.03],
    [0.11, head - 0.03, 0.03],
    [0.11, head + 0.16, 0.03],
    [0.11, head + 0.28, 0.03],
  ];
  const limbs: Limb[] = [limb(bole, [0.5, 0.37, 0.33, 0.4, 0.46, 0.36, 0.3])];
  const leaves: number[] = [];
  const middle: Point = [0.11, head, 0.03];
  for (let k = 0; k < 8; k++) {
    const a = k * 0.785 + rand() * 0.4;
    const long = 0.36 + rand() * 0.12;
    const lift = 0.05 + rand() * 0.2;
    limbs.push(
      limb(
        [
          [middle[0] + Math.cos(a) * 0.25, middle[1] - 0.5, middle[2] + Math.sin(a) * 0.25],
          [middle[0] + Math.cos(a) * 0.32, middle[1] - 0.16, middle[2] + Math.sin(a) * 0.32],
          [middle[0] + Math.cos(a) * long, middle[1] + lift, middle[2] + Math.sin(a) * long],
          [
            middle[0] + Math.cos(a) * (long + 0.08),
            middle[1] + lift + 0.12,
            middle[2] + Math.sin(a) * (long + 0.08),
          ],
        ],
        [0.1, 0.17, 0.165, 0.12]
      )
    );
  }
  const poles = 38;
  for (let i = 0; i < poles; i++) {
    const a = i * 2.39996 + rand() * 0.4;
    const out = Math.sqrt((i + 0.5) / poles);
    const foot: Point = [
      middle[0] + Math.cos(a) * 0.42 * out,
      middle[1] + 0.1 + 0.16 * (1 - out),
      middle[2] + Math.sin(a) * 0.42 * out,
    ];
    const long = (3.15 - 0.95 * out) * (0.85 + rand() * 0.3);
    // Outer poles start wide and turn up; inner ones stand straight.
    const splay = 0.75 * out + (rand() - 0.5) * 0.16;
    const points: Point[] = Array.from({ length: 6 }, (_, k) => {
      const s = k / 5;
      const side = Math.sin(splay) * long * (s - 0.2 * s * s);
      return [
        foot[0] + Math.cos(a) * side,
        foot[1] + Math.cos(splay) * long * (s + 0.06 * s * s),
        foot[2] + Math.sin(a) * side,
      ];
    });
    limbs.push(
      limb(
        points,
        points.map((_, k) => 0.032 * (1 - k / 5.7) + 0.003)
      )
    );
    for (let k = 0; k < 74; k++) {
      const s = 0.16 + 0.84 * Math.pow((k + rand()) / 74, 0.85);
      const [x, y, z] = at(points, s);
      const b = rand() * Math.PI * 2,
        r = 0.06 + rand() * 0.24;
      leaves.push(x + Math.cos(b) * r, y + rand() * 0.16, z + Math.sin(b) * r, 0.06);
    }
  }
  limbs.sort((p, q) => q.area - p.area);
  return measureTree(limbs, Float32Array.from(leaves));
}
