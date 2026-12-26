/**
 * One modelled bird for a whole flock (art entry G2): a pigeon, a rook or a
 * black-headed gull. The geometry is the bird in level flight; every other
 * pose is a morph target, so one instanced draw shows each bird of a flock in
 * its own pose with the game's ordinary material and shadows.
 *
 * Metres, beak along +z. In flight the origin is the middle of the body; a
 * standing bird's origin is the ground between its feet.
 */
import * as THREE from 'three';

export type BirdKind = 'pigeon' | 'rook' | 'gull';

/** What a flock may ask of each bird, in the order of the morph targets. */
export const BIRD_MORPHS = [
  /** Wings folded, on its legs. */
  'stand',
  /** Wings raised 65 degrees, and lowered 50. */
  'up',
  'down',
  /** The hand bent up from the wrist; below 0 it trails downwards. */
  'tip',
  /** Tail fanned and legs reaching, to land. */
  'flare',
  /** On top of `stand`: beak at the ground. */
  'peck',
  /** On top of `stand`: left foot forward; below 0 the right one. */
  'stride',
  /** On top of `stand`: head pushed forward; below 0 sunk between the shoulders. */
  'thrust',
  /** On top of `stand`: head turned to its left; below 0 to its right. */
  'turn',
] as const;
export type BirdMorph = (typeof BIRD_MORPHS)[number];
export const MORPH_COUNT = BIRD_MORPHS.length;

export const WING_UP = (65 * Math.PI) / 180;
export const WING_DOWN = (50 * Math.PI) / 180;

type Two = readonly [number, number];
/** Along the spine: z, y, half width, half height. */
type Ring = readonly [z: number, y: number, rx: number, ry: number];
/** One line across the wing: metres from the shoulder, leading edge, trailing edge. */
type Station = readonly [out: number, lead: number, trail: number];

interface Species {
  flying: readonly Ring[];
  /** The same rings when it stands, origin at its feet. */
  standing: readonly Two[];
  pecking: readonly Two[];
  /** How much lower it stands than drawn below: feathered thighs hide the upper leg. */
  low: number;
  /** Which ring the neck starts at: what `thrust` and `turn` move. */
  neck: number;
  shoulder: { x: number; y: number; z: number };
  wrist: number;
  wing: readonly Station[];
  /** Folded: where the wing's front and tip lie beside the standing body, z and y. */
  folded: { front: Two; tip: Two; deep: number };
  tail: { long: number; root: number; end: number; wedge: number };
  legs: { apart: number; hip: Two; thick: number };
  eye: { ring: string; size: number };
  beakRing: number;
  colours: {
    body: (ring: number, up: number) => string;
    wingTop: (station: number, chord: number) => string;
    wingUnder: (station: number, chord: number) => string;
    tail: (end: boolean) => string;
    leg: string;
  };
}

const PIGEON: Species = {
  flying: [
    [-0.125, 0.012, 0.02, 0.016],
    [-0.085, 0.008, 0.043, 0.036],
    [-0.035, -0.002, 0.06, 0.056],
    [0.02, -0.006, 0.066, 0.064],
    [0.068, 0.0, 0.058, 0.057],
    [0.106, 0.014, 0.04, 0.042],
    [0.136, 0.027, 0.03, 0.032],
    [0.164, 0.036, 0.029, 0.031],
    [0.185, 0.036, 0.021, 0.022],
    [0.199, 0.033, 0.009, 0.01],
    [0.226, 0.027, 0.002, 0.003],
  ],
  standing: [
    [-0.118, 0.115],
    [-0.085, 0.128],
    [-0.043, 0.146],
    [0.004, 0.166],
    [0.043, 0.193],
    [0.066, 0.227],
    [0.077, 0.262],
    [0.087, 0.295],
    [0.108, 0.301],
    [0.122, 0.298],
    [0.147, 0.289],
  ],
  pecking: [
    [-0.12, 0.178],
    [-0.086, 0.18],
    [-0.042, 0.176],
    [0.008, 0.164],
    [0.055, 0.143],
    [0.09, 0.115],
    [0.111, 0.085],
    [0.127, 0.055],
    [0.137, 0.037],
    [0.143, 0.024],
    [0.151, 0.002],
  ],
  low: 0.012,
  neck: 5,
  shoulder: { x: 0.04, y: 0.032, z: 0.045 },
  wrist: 0.17,
  wing: [
    [0, 0.045, -0.11],
    [0.075, 0.062, -0.12],
    [0.17, 0.072, -0.118],
    [0.25, 0.045, -0.115],
    [0.32, 0.0, -0.105],
    [0.385, -0.062, -0.095],
  ],
  folded: { front: [0.062, 0.208], tip: [-0.178, 0.112], deep: 0.068 },
  tail: { long: 0.13, root: 0.024, end: 0.045, wedge: 0.012 },
  legs: { apart: 0.027, hip: [-0.006, 0.12], thick: 0.006 },
  eye: { ring: '#d8642c', size: 0.0085 },
  beakRing: 9,
  colours: {
    body: (ring, up) => {
      if (ring >= 10) return '#4a4a4e';
      if (ring === 9) return up > 0.2 ? '#e9e6e0' : '#5a5659';
      if (ring >= 7) return '#5d6975';
      if (ring >= 5) return up > 0 ? '#46705f' : '#6b5072';
      if (ring <= 1) return up > 0 ? '#c9ced4' : '#8d97a3';
      return up > 0.3 ? '#8b96a3' : '#79848f';
    },
    wingTop: (station, chord) => {
      if (station >= 4) return '#3a4149';
      if (chord === 2) return station < 3 ? '#2a2f36' : '#5b646e';
      if (chord === 3) return station < 3 ? '#8c96a2' : '#4b535c';
      return station === 3 ? '#87919d' : '#a5aeb8';
    },
    wingUnder: (station, chord) => (chord === 3 || station >= 5 ? '#7f8892' : '#d5dade'),
    tail: (end) => (end ? '#2d333a' : '#8d97a3'),
    leg: '#96474a',
  },
};

const ROOK: Species = {
  flying: [
    [-0.14, 0.012, 0.024, 0.02],
    [-0.1, 0.006, 0.05, 0.044],
    [-0.045, -0.004, 0.066, 0.062],
    [0.015, -0.006, 0.071, 0.068],
    [0.07, 0.002, 0.061, 0.058],
    [0.112, 0.014, 0.045, 0.045],
    [0.145, 0.025, 0.036, 0.037],
    [0.18, 0.034, 0.035, 0.036],
    [0.208, 0.034, 0.024, 0.024],
    [0.228, 0.03, 0.013, 0.015],
    [0.283, 0.02, 0.002, 0.003],
  ],
  standing: [
    [-0.138, 0.16],
    [-0.1, 0.17],
    [-0.05, 0.187],
    [0.008, 0.208],
    [0.055, 0.236],
    [0.084, 0.268],
    [0.101, 0.302],
    [0.116, 0.337],
    [0.144, 0.342],
    [0.163, 0.338],
    [0.216, 0.32],
  ],
  pecking: [
    [-0.138, 0.23],
    [-0.1, 0.231],
    [-0.046, 0.226],
    [0.012, 0.21],
    [0.066, 0.184],
    [0.104, 0.151],
    [0.127, 0.117],
    [0.147, 0.083],
    [0.157, 0.059],
    [0.163, 0.043],
    [0.176, -0.004],
  ],
  low: 0.042,
  neck: 5,
  shoulder: { x: 0.044, y: 0.032, z: 0.05 },
  wrist: 0.2,
  // The last lines step in and out: five fingers of the hand, apart in the air.
  wing: [
    [0, 0.05, -0.12],
    [0.09, 0.075, -0.135],
    [0.2, 0.085, -0.13],
    [0.29, 0.07, -0.125],
    [0.335, 0.058, -0.075],
    [0.355, 0.052, -0.118],
    [0.395, 0.032, -0.03],
    [0.41, 0.026, -0.08],
    [0.455, -0.008, -0.03],
  ],
  folded: { front: [0.076, 0.25], tip: [-0.232, 0.155], deep: 0.08 },
  tail: { long: 0.165, root: 0.028, end: 0.06, wedge: 0.035 },
  legs: { apart: 0.032, hip: [-0.004, 0.165], thick: 0.0075 },
  eye: { ring: '#26221f', size: 0.008 },
  beakRing: 9,
  colours: {
    body: (ring, up) => {
      if (ring >= 10) return '#4b4742';
      if (ring >= 8) return '#8f887c'; // the bare grey face of a grown rook
      if (ring >= 5) return up > 0 ? '#25222f' : '#1b1a20';
      return up > 0.3 ? '#22212c' : '#17171b';
    },
    wingTop: (station, chord) =>
      station >= 4 ? '#17171c' : chord === 1 ? '#2b2b3a' : chord === 2 ? '#23232f' : '#1a1a21',
    wingUnder: (station) => (station >= 3 ? '#2a2a2e' : '#1d1d20'),
    tail: () => '#1a1a21',
    leg: '#26242a',
  },
};

const GULL: Species = {
  flying: [
    [-0.125, 0.012, 0.018, 0.015],
    [-0.088, 0.008, 0.038, 0.033],
    [-0.038, -0.001, 0.053, 0.05],
    [0.018, -0.004, 0.058, 0.056],
    [0.065, 0.001, 0.05, 0.049],
    [0.102, 0.013, 0.036, 0.037],
    [0.13, 0.023, 0.03, 0.031],
    [0.158, 0.03, 0.03, 0.031],
    [0.182, 0.029, 0.02, 0.02],
    [0.197, 0.026, 0.009, 0.01],
    [0.232, 0.018, 0.002, 0.003],
  ],
  standing: [
    [-0.13, 0.158],
    [-0.092, 0.16],
    [-0.042, 0.166],
    [0.013, 0.178],
    [0.055, 0.198],
    [0.078, 0.228],
    [0.089, 0.258],
    [0.101, 0.288],
    [0.126, 0.292],
    [0.142, 0.289],
    [0.176, 0.28],
  ],
  pecking: [
    [-0.128, 0.196],
    [-0.09, 0.196],
    [-0.04, 0.19],
    [0.014, 0.176],
    [0.062, 0.154],
    [0.094, 0.124],
    [0.113, 0.094],
    [0.13, 0.062],
    [0.14, 0.04],
    [0.146, 0.026],
    [0.157, -0.004],
  ],
  low: 0.04,
  neck: 5,
  shoulder: { x: 0.036, y: 0.03, z: 0.045 },
  wrist: 0.23,
  wing: [
    [0, 0.04, -0.085],
    [0.11, 0.072, -0.085],
    [0.23, 0.088, -0.07],
    [0.33, 0.062, -0.065],
    [0.42, 0.018, -0.06],
    [0.5, -0.05, -0.068],
  ],
  folded: { front: [0.07, 0.204], tip: [-0.24, 0.168], deep: 0.056 },
  tail: { long: 0.115, root: 0.024, end: 0.044, wedge: 0.003 },
  legs: { apart: 0.024, hip: [0.0, 0.14], thick: 0.0055 },
  eye: { ring: '#201c1c', size: 0.0085 },
  beakRing: 9,
  colours: {
    body: (ring, up) => {
      if (ring >= 9) return '#a5342c';
      if (ring >= 5) return '#f3f3f0';
      return up > 0.55 && ring >= 2 ? '#a9b4be' : '#f1f2f0';
    },
    wingTop: (station, chord) => {
      if (station >= 5) return '#1b1c1e';
      if (station === 4) return chord >= 2 ? '#2a2b2d' : '#f0f1ef';
      if (station === 3) return chord === 3 ? '#77818b' : chord === 0 ? '#f0f1ef' : '#aab5bf';
      return chord === 3 ? '#e3e7e9' : '#a4afba';
    },
    wingUnder: (station, chord) =>
      station >= 5 ? '#2a2b2d' : station === 4 && chord >= 2 ? '#5a5f64' : '#dfe3e6',
    tail: () => '#f4f4f2',
    leg: '#a5342c',
  },
};

const SPECIES: Record<BirdKind, Species> = { pigeon: PIGEON, rook: ROOK, gull: GULL };

type Pose = { [K in BirdMorph]?: number };
type V = [number, number, number];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Every corner of the bird in one pose, always in the same order. */
function corners(spec: Species, pose: Pose, sides: number, rings: readonly number[]): V[] {
  const out: V[] = [];
  const stands = (pose.stand ?? 0) > 0;
  const pecks = pose.peck ?? 0;
  const { flying, standing, pecking } = spec;
  const last = flying.length - 1;

  // ---- the body, a tube along its spine
  const spine = flying.map(([z, y], i): Two => {
    if (!stands) return [z, y];
    const a = standing[i],
      b = pecking[i];
    const low = spec.low * lerp(1, 1 - i / last, pecks);
    return [lerp(a[0], b[0], pecks), lerp(a[1], b[1], pecks) - low];
  });
  /** How far a ring follows the head: 0 at the neck's foot, 1 from the head on. */
  const headed = (i: number) => Math.min(1, Math.max(0, (i - spec.neck + 1) / 3));
  const thrust = pose.thrust ?? 0;
  spine.forEach((p, i) => {
    const h = headed(i);
    spine[i] = [p[0] + 0.034 * thrust * h, p[1] - (thrust < 0 ? -thrust * 0.045 : 0) * h];
  });
  const pivot = spine[spec.neck];
  const turned = (p: V, h: number): V => {
    const a = (pose.turn ?? 0) * 1.05 * h;
    if (!a) return p;
    const x = p[0],
      z = p[2] - pivot[0];
    return [x * Math.cos(a) + z * Math.sin(a), p[1], pivot[0] - x * Math.sin(a) + z * Math.cos(a)];
  };
  const radius = (i: number): Two => {
    const [, , rx, ry] = flying[i];
    // Sitting, the breast is rounder; the neck thinner when it reaches down.
    const plump = stands && i > 1 && i < spec.neck ? 1.1 : 1;
    return [rx * plump, ry * plump];
  };
  const along = (i: number): Two => {
    const a = spine[Math.max(0, i - 1)],
      b = spine[Math.min(last, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (const i of rings) {
    const [z, y] = spine[i];
    const [rx, ry] = radius(i);
    const [dz, dy] = along(i);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const x = Math.sin(a) * rx,
        up = Math.cos(a) * ry;
      out.push(turned([x, y + up * dz, z - up * dy], headed(i)));
    }
  }

  // ---- the tail: a plate with a top and an underside
  const { long, root, end, wedge } = spec.tail;
  const flare = pose.flare ?? 0;
  const [tz, ty] = spine[0];
  const [dz, dy] = along(0);
  const wide = lerp(end, end * (stands ? 0.72 : 1.9), stands ? 1 : flare);
  for (const layer of [0.004, -0.004])
    for (const [back, half] of [
      [-0.045, root],
      [long * 0.55, lerp(root, wide, 0.62)],
      [long, wide],
    ] as const)
      for (const c of [-1, 0, 1]) {
        const far = back - (back === long ? Math.abs(c) * wedge * (1 + 2 * flare) : 0);
        const sag = layer - (stands ? 0 : flare * 0.16) * Math.max(0, back);
        out.push([
          c * half,
          ty - dy * far + sag * dz + (1 - Math.abs(c)) * 0.004,
          tz - dz * far - sag * dy,
        ]);
      }

  // ---- the wings
  const { shoulder, wrist, wing, folded } = spec;
  const lift = (pose.up ?? 0) * WING_UP - (pose.down ?? 0) * WING_DOWN;
  const hand = lift + (pose.tip ?? 0) * 0.6;
  const span = wing[wing.length - 1][0];
  const bodyAt = (z: number): Two => {
    for (let i = 0; i < last; i++)
      if (z <= spine[i + 1][0] || i === spec.neck) {
        const t = Math.min(1, Math.max(0, (z - spine[i][0]) / (spine[i + 1][0] - spine[i][0])));
        const a = radius(i),
          b = radius(i + 1);
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      }
    return radius(0);
  };
  // Pecking tips the whole back forward: the folded wing goes with the first rings.
  const lean = stands
    ? Math.atan2(spine[3][1] - spine[0][1], spine[3][0] - spine[0][0]) -
      Math.atan2(standing[3][1] - standing[0][1], standing[3][0] - standing[0][0])
    : 0;
  const swing = ([z, y]: Two): Two => {
    const rz = z - standing[2][0],
      ry = y - standing[2][1];
    const c = Math.cos(lean),
      s = Math.sin(lean);
    return [spine[2][0] + rz * c - ry * s, spine[2][1] + rz * s + ry * c];
  };
  const front = swing(folded.front),
    tip = swing(folded.tip);
  for (const side of [1, -1])
    for (const top of [true, false])
      for (const [o, lead, trail] of wing)
        for (let c = 0; c < 4; c++) {
          const chord = c / 3;
          if (stands) {
            const t = o / span;
            // Closed, the wing is a long leaf: deepest a third of the way back.
            const deep = folded.deep * Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * t) ** 0.72);
            const z = lerp(front[0], tip[0], t),
              y = lerp(front[1], tip[1], t) - deep * (0.62 - chord);
            const [rx] = bodyAt(z);
            const round = Math.sqrt(Math.max(0.12, 1 - (1.25 * (chord - 0.42)) ** 2));
            const x = Math.max(0.012, rx * 1.08) * round + (top ? 0.007 : 0);
            // The hands cross over the tail.
            out.push([side * lerp(x, 0.014 + (top ? 0.004 : 0), t ** 3), y, z]);
            continue;
          }
          const arm = Math.min(o, wrist),
            rest = o - arm;
          const camber = 0.013 * Math.sin(Math.PI * Math.min(1, chord * 1.25)) * (1 - o / span / 2);
          const x = shoulder.x + arm * Math.cos(lift) + rest * Math.cos(hand);
          const y = shoulder.y + arm * Math.sin(lift) + rest * Math.sin(hand);
          const thick = camber + (top ? 0.004 : -0.002);
          out.push([
            side * (x - thick * Math.sin(lift)),
            y + thick * Math.cos(lift),
            shoulder.z + lerp(lead, trail, chord),
          ]);
        }

  // ---- legs and toes: tucked up along the belly in the air
  const { apart, hip, thick } = spec.legs;
  for (const side of [1, -1]) {
    const knee: V = stands
      ? [side * apart, hip[1] - spec.low, hip[0]]
      : [side * apart * 0.8, flying[2][1] - flying[2][3] * 0.7, flying[2][0]];
    const step = (pose.stride ?? 0) * side * 0.036;
    const down: V = [side * apart * 0.9, knee[1] - 0.075, knee[2] + 0.05];
    const tucked: V = [side * apart * 0.6, flying[1][1] - flying[1][3] * 0.75, flying[1][0]];
    const foot: V = stands
      ? [side * apart, 0.004, hip[0] + 0.012 + step]
      : ([0, 1, 2].map((k) => lerp(tucked[k], down[k], flare)) as V);
    const size = stands ? 1 : lerp(0.3, 1, flare);
    for (const p of [knee, foot])
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI * 2;
        out.push([p[0] + Math.sin(a) * thick, p[1], p[2] + Math.cos(a) * thick]);
      }
    for (const [a, l] of [
      [0, 0.042],
      [0.6, 0.036],
      [-0.6, 0.036],
      [Math.PI, 0.022],
    ] as const) {
      const w = thick * 0.9;
      const s = Math.sin(a),
        c = Math.cos(a);
      out.push(
        [foot[0] + c * w, foot[1], foot[2] - s * w],
        [foot[0] - c * w, foot[1], foot[2] + s * w],
        [foot[0] + s * l * size, foot[1] - (stands ? 0.002 : 0.004), foot[2] + c * l * size]
      );
    }
  }

  // ---- eyes
  const eyeRing = 7;
  const [ez, ey] = [0, 1].map((k) => lerp(spine[eyeRing][k], spine[eyeRing + 1][k], 0.5));
  const [ex, eh] = [0, 1].map((k) => lerp(radius(eyeRing)[k], radius(eyeRing + 1)[k], 0.36));
  const [fz, fy] = along(eyeRing);
  for (const side of [1, -1]) {
    const middle: V = [side * (ex + 0.001), ey + eh * 0.22 * fz, ez - eh * 0.22 * fy];
    out.push(turned([middle[0] + side * 0.0015, middle[1], middle[2]], 1));
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      out.push(
        turned(
          [
            middle[0] - side * 0.0012,
            middle[1] + Math.cos(a) * spec.eye.size,
            middle[2] + Math.sin(a) * spec.eye.size,
          ],
          1
        )
      );
    }
  }
  return out;
}

/** The triangles and colours, once for every pose. */
function skin(spec: Species, sides: number, rings: readonly number[]) {
  const index: number[] = [];
  const colours: string[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip = false) =>
    flip ? index.push(a, c, b, a, d, c) : index.push(a, b, c, a, c, d);
  // body
  rings.forEach((ring, r) => {
    for (let s = 0; s < sides; s++) {
      colours.push(spec.colours.body(ring, Math.cos((s / sides) * Math.PI * 2)));
      if (r === rings.length - 1) continue;
      const n = (s + 1) % sides;
      quad(r * sides + s, r * sides + n, (r + 1) * sides + n, (r + 1) * sides + s, true);
    }
  });
  let at = rings.length * sides;
  // tail
  for (const under of [false, true]) {
    for (let row = 0; row < 3; row++)
      for (let c = 0; c < 3; c++) {
        colours.push(spec.colours.tail(row === 2));
        if (row < 2 && c < 2) {
          const a = at + row * 3 + c;
          quad(a, a + 1, a + 4, a + 3, under);
        }
      }
    at += 9;
  }
  // wings
  const lines = spec.wing.length;
  for (const side of [1, -1])
    for (const top of [true, false]) {
      for (let l = 0; l < lines; l++)
        for (let c = 0; c < 4; c++) {
          colours.push((top ? spec.colours.wingTop : spec.colours.wingUnder)(l, c));
          if (l < lines - 1 && c < 3) {
            const a = at + l * 4 + c;
            quad(a, a + 4, a + 5, a + 1, side > 0 !== top);
          }
        }
      at += lines * 4;
    }
  // legs
  for (let leg = 0; leg < 2; leg++) {
    for (let i = 0; i < 18; i++) colours.push(spec.colours.leg);
    for (let s = 0; s < 3; s++) {
      const n = (s + 1) % 3;
      quad(at + s, at + n, at + 3 + n, at + 3 + s, true);
    }
    for (let t = 0; t < 4; t++) index.push(at + 6 + t * 3, at + 7 + t * 3, at + 8 + t * 3);
    at += 18;
  }
  // eyes
  for (const side of [1, -1]) {
    colours.push('#0c0b0c');
    for (let s = 0; s < 6; s++) {
      colours.push(spec.eye.ring);
      const a = at + 1 + s,
        b = at + 1 + ((s + 1) % 6);
      if (side > 0) index.push(at, a, b);
      else index.push(at, b, a);
    }
    at += 7;
  }
  return { index, colours };
}

const flat = (points: readonly V[]) => {
  const a = new Float32Array(points.length * 3);
  points.forEach((p, i) => a.set(p, i * 3));
  return a;
};

function normals(position: Float32Array, index: readonly number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(index as number[]);
  g.computeVertexNormals();
  return g.getAttribute('normal').array as Float32Array;
}

const NEAR_RINGS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const FAR_RINGS = [0, 2, 4, 6, 8, 10];

/**
 * The bird, with its nine morph targets. `far` has the same outline with a
 * third of the triangles in its body. Both take the same instance numbers.
 */
export function birdGeometry(kind: BirdKind, far = false): THREE.BufferGeometry {
  const spec = SPECIES[kind];
  const sides = far ? 5 : 10;
  const rings = far ? FAR_RINGS : NEAR_RINGS;
  const { index, colours } = skin(spec, sides, rings);
  const build = (pose: Pose) => {
    const position = flat(corners(spec, pose, sides, rings));
    return { position, normal: normals(position, index) };
  };
  const base = build({});
  const stand = build({ stand: 1 });
  const geometry = new THREE.BufferGeometry();
  geometry.name = `flock-${kind}${far ? '-far' : ''}`;
  geometry.setAttribute('position', new THREE.BufferAttribute(base.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(base.normal, 3));
  const dye = new THREE.Color(),
    paint = new Float32Array(colours.length * 3);
  colours.forEach((c, i) => dye.set(c).toArray(paint, i * 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  geometry.setIndex(index);
  const position: THREE.BufferAttribute[] = [],
    normal: THREE.BufferAttribute[] = [];
  const minus = (a: Float32Array, b: Float32Array) =>
    new THREE.BufferAttribute(
      a.map((v, i) => v - b[i]),
      3
    );
  for (const morph of BIRD_MORPHS) {
    const onStand = ['peck', 'stride', 'thrust', 'turn'].includes(morph);
    const shape =
      morph === 'stand' ? stand : build(onStand ? { stand: 1, [morph]: 1 } : { [morph]: 1 });
    const from = onStand ? stand : base;
    position.push(minus(shape.position, from.position));
    normal.push(minus(shape.normal, from.normal));
  }
  geometry.morphAttributes.position = position;
  geometry.morphAttributes.normal = normal;
  geometry.morphTargetsRelative = true;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 0.65);
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(-0.6, -0.5, -0.4),
    new THREE.Vector3(0.6, 0.6, 0.4)
  );
  return geometry;
}
